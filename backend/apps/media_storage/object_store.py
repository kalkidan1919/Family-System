import hashlib
import mimetypes
import os
from functools import lru_cache
from typing import BinaryIO, Optional, Tuple
from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404, StreamingHttpResponse


def is_object_storage_enabled() -> bool:
    """Returns True when persistent S3/R2/Supabase/MinIO object storage is configured and enabled."""
    backend_mode = (getattr(settings, 'STORAGE_BACKEND', 'local') or 'local').strip().lower()
    if backend_mode not in ('s3', 'r2', 'minio', 'supabase'):
        return False
    return bool(
        getattr(settings, 'S3_BUCKET_NAME', '')
        and getattr(settings, 'S3_ACCESS_KEY_ID', '')
        and getattr(settings, 'S3_SECRET_ACCESS_KEY', '')
    )


def get_active_storage_bucket_label() -> str:
    if is_object_storage_enabled():
        return str(getattr(settings, 'S3_BUCKET_NAME', 'kinkeep-media'))
    return 'local-media-vault'


@lru_cache(maxsize=4)
def _build_s3_client(endpoint_url: str, access_key: str, secret_key: str, region_name: str, addressing_style: str):
    import boto3
    from botocore.config import Config

    cfg_kwargs = {}
    if addressing_style in ('path', 'virtual'):
        cfg_kwargs['s3'] = {'addressing_style': addressing_style}

    kwargs = {
        'aws_access_key_id': access_key,
        'aws_secret_access_key': secret_key,
        'region_name': region_name or 'auto',
    }
    if endpoint_url:
        kwargs['endpoint_url'] = endpoint_url
    if cfg_kwargs:
        kwargs['config'] = Config(**cfg_kwargs)
    return boto3.client('s3', **kwargs)


def get_s3_client():
    return _build_s3_client(
        str(getattr(settings, 'S3_ENDPOINT_URL', '') or ''),
        str(getattr(settings, 'S3_ACCESS_KEY_ID', '') or ''),
        str(getattr(settings, 'S3_SECRET_ACCESS_KEY', '') or ''),
        str(getattr(settings, 'S3_REGION_NAME', 'auto') or 'auto'),
        str(getattr(settings, 'S3_ADDRESSING_STYLE', 'auto') or 'auto'),
    )


def resolve_safe_local_path(storage_key: str) -> Optional[str]:
    """Resolves a relative storage key safely inside settings.MEDIA_ROOT."""
    clean_key = (storage_key or '').lstrip('/\\')
    if not clean_key or '..' in clean_key.split('/') or '..' in clean_key.split('\\'):
        return None
    media_root = os.path.abspath(str(settings.MEDIA_ROOT))
    candidate = os.path.abspath(os.path.join(media_root, clean_key))
    if not candidate.startswith(media_root + os.sep):
        return None
    return candidate


def put_storage_object(
    storage_key: str,
    file_obj: BinaryIO,
    content_type: str = 'application/octet-stream',
) -> Tuple[str, int]:
    """
    Stores a binary upload either in configured S3-compatible object storage or local MEDIA_ROOT.
    Returns (sha256_hex, actual_byte_count).
    """
    hasher = hashlib.sha256()
    actual_bytes = 0

    if hasattr(file_obj, 'seek'):
        file_obj.seek(0)

    if is_object_storage_enabled():
        chunks = []
        if hasattr(file_obj, 'chunks'):
            for chunk in file_obj.chunks():
                hasher.update(chunk)
                actual_bytes += len(chunk)
                chunks.append(chunk)
            payload = b''.join(chunks)
        else:
            payload = file_obj.read()
            hasher.update(payload)
            actual_bytes = len(payload)

        client = get_s3_client()
        client.put_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=storage_key,
            Body=payload,
            ContentType=content_type or 'application/octet-stream',
        )
        return hasher.hexdigest(), actual_bytes

    dest_path = resolve_safe_local_path(storage_key)
    if not dest_path:
        raise SuspiciousFileOperation("Invalid media storage key.")

    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    try:
        with open(dest_path, 'wb+') as dest:
            if hasattr(file_obj, 'chunks'):
                for chunk in file_obj.chunks():
                    dest.write(chunk)
                    hasher.update(chunk)
                    actual_bytes += len(chunk)
            else:
                data = file_obj.read()
                dest.write(data)
                hasher.update(data)
                actual_bytes = len(data)
    except Exception:
        if os.path.isfile(dest_path):
            try:
                os.remove(dest_path)
            except OSError:
                pass
        raise

    return hasher.hexdigest(), actual_bytes


def open_storage_response(storage_key: str, content_type: Optional[str] = None, cache_seconds: int = 3600):
    """
    Serves a stored media file cleanly from S3-compatible object storage or local MEDIA_ROOT.
    Falls back to local MEDIA_ROOT if an object was created locally before migrating to S3.
    """
    guessed_type = content_type or mimetypes.guess_type(storage_key)[0] or 'application/octet-stream'

    if is_object_storage_enabled():
        try:
            client = get_s3_client()
            obj = client.get_object(Bucket=settings.S3_BUCKET_NAME, Key=storage_key)
            body = obj['Body']
            resp = StreamingHttpResponse(
                body.iter_chunks(chunk_size=65536),
                content_type=obj.get('ContentType') or guessed_type,
            )
            if obj.get('ContentLength') is not None:
                resp['Content-Length'] = str(obj['ContentLength'])
            resp['Cache-Control'] = f'public, max-age={cache_seconds}'
            return resp
        except Exception as exc:
            # Allow seamless read fallback if file exists on local volume during migration
            local_fallback = resolve_safe_local_path(storage_key)
            if local_fallback and os.path.isfile(local_fallback):
                resp = FileResponse(open(local_fallback, 'rb'), content_type=guessed_type)
                resp['Cache-Control'] = f'public, max-age={cache_seconds}'
                return resp
            raise Http404("Media binary not found.") from exc

    local_path = resolve_safe_local_path(storage_key)
    if not local_path or not os.path.isfile(local_path):
        raise Http404("Media file not found.")
    resp = FileResponse(open(local_path, 'rb'), content_type=guessed_type)
    resp['Cache-Control'] = f'public, max-age={cache_seconds}'
    return resp


def delete_storage_object(storage_key: str) -> None:
    if not storage_key:
        return
    if is_object_storage_enabled():
        try:
            client = get_s3_client()
            client.delete_object(Bucket=settings.S3_BUCKET_NAME, Key=storage_key)
        except Exception:
            pass
    local_path = resolve_safe_local_path(storage_key)
    if local_path and os.path.isfile(local_path):
        try:
            os.remove(local_path)
        except OSError:
            pass


def object_exists_and_size(storage_key: str, bucket_name: Optional[str] = None) -> Tuple[bool, int]:
    """Checks physical existence and byte size on S3 (when configured) or local MEDIA_ROOT."""
    if is_object_storage_enabled() and bucket_name != 'local-media-vault':
        try:
            client = get_s3_client()
            target_bucket = bucket_name or settings.S3_BUCKET_NAME
            head = client.head_object(Bucket=target_bucket, Key=storage_key)
            return True, int(head.get('ContentLength', 0))
        except Exception:
            return False, 0

    local_path = resolve_safe_local_path(storage_key)
    if not local_path or not os.path.isfile(local_path):
        return False, 0
    return True, os.path.getsize(local_path)

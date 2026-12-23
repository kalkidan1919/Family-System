import hashlib
import logging
import mimetypes
import os
from functools import lru_cache
from typing import BinaryIO, Optional, Tuple
from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404, StreamingHttpResponse
from rest_framework import status
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)


class StorageBackendError(APIException):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = "Unable to store media in cloud object storage. Please verify storage configuration and try again."
    default_code = "STORAGE_ERROR"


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

    cfg_kwargs = {
        'request_checksum_calculation': 'when_required',
        'response_checksum_validation': 'when_required',
    }
    if addressing_style in ('path', 'virtual'):
        cfg_kwargs['s3'] = {'addressing_style': addressing_style}

    try:
        client_config = Config(**cfg_kwargs)
    except TypeError:
        # Fallback for older botocore releases without checksum calculation flags
        legacy_kwargs = {'s3': cfg_kwargs['s3']} if 's3' in cfg_kwargs else {}
        client_config = Config(**legacy_kwargs) if legacy_kwargs else None

    kwargs = {
        'aws_access_key_id': access_key,
        'aws_secret_access_key': secret_key,
        'region_name': region_name or 'auto',
    }
    clean_endpoint = (endpoint_url or '').strip().rstrip('/')
    if clean_endpoint:
        kwargs['endpoint_url'] = clean_endpoint
    if client_config is not None:
        kwargs['config'] = client_config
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
        try:
            client = get_s3_client()
            file_size_hint = getattr(file_obj, 'size', None)
            if (
                file_size_hint
                and file_size_hint > 20 * 1024 * 1024
                and hasattr(file_obj, 'chunks')
                and hasattr(file_obj, 'seek')
            ):
                for chunk in file_obj.chunks():
                    hasher.update(chunk)
                    actual_bytes += len(chunk)
                file_obj.seek(0)
                client.upload_fileobj(
                    file_obj,
                    settings.S3_BUCKET_NAME,
                    storage_key,
                    ExtraArgs={'ContentType': content_type or 'application/octet-stream'},
                )
                return hasher.hexdigest(), actual_bytes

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

            client.put_object(
                Bucket=settings.S3_BUCKET_NAME,
                Key=storage_key,
                Body=payload,
                ContentType=content_type or 'application/octet-stream',
            )
            return hasher.hexdigest(), actual_bytes
        except Exception as exc:
            logger.exception("Object storage upload failed for key %s: %s", storage_key, exc)
            raise StorageBackendError(
                "Unable to store uploaded file in cloud object storage. Please verify storage credentials and try again."
            ) from exc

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


def _build_local_file_response(
    local_path: str,
    guessed_type: str,
    cache_seconds: int,
    range_header: Optional[str] = None,
    cache_control_override: Optional[str] = None,
    content_disposition: Optional[str] = None,
    nosniff: bool = False,
):
    total_size = os.path.getsize(local_path)
    cache_hdr = cache_control_override or f'public, max-age={cache_seconds}'
    if range_header and range_header.strip().lower().startswith('bytes=') and total_size > 0:
        spec = range_header.strip()[6:].split(',')[0].strip()
        if '-' in spec:
            start_s, end_s = spec.split('-', 1)
            try:
                if start_s == '' and end_s != '':
                    suffix_len = int(end_s)
                    start = max(0, total_size - suffix_len)
                    end = total_size - 1
                else:
                    start = int(start_s)
                    end = int(end_s) if end_s else total_size - 1
                if 0 <= start <= end < total_size:
                    length = end - start + 1
                    f = open(local_path, 'rb')
                    f.seek(start)
                    data = f.read(length)
                    f.close()
                    from django.http import HttpResponse
                    resp = HttpResponse(data, status=206, content_type=guessed_type)
                    resp['Content-Range'] = f'bytes {start}-{end}/{total_size}'
                    resp['Content-Length'] = str(length)
                    resp['Accept-Ranges'] = 'bytes'
                    resp['Cache-Control'] = cache_hdr
                    if content_disposition:
                        resp['Content-Disposition'] = content_disposition
                    if nosniff:
                        resp['X-Content-Type-Options'] = 'nosniff'
                    return resp
            except ValueError:
                pass
    resp = FileResponse(open(local_path, 'rb'), content_type=guessed_type)
    resp['Accept-Ranges'] = 'bytes'
    resp['Cache-Control'] = cache_hdr
    if content_disposition:
        resp['Content-Disposition'] = content_disposition
    if nosniff:
        resp['X-Content-Type-Options'] = 'nosniff'
    return resp


def open_storage_response(
    storage_key: str,
    content_type: Optional[str] = None,
    cache_seconds: int = 3600,
    range_header: Optional[str] = None,
    is_private: bool = False,
    bucket_name: Optional[str] = None,
    content_disposition: Optional[str] = None,
    no_store: bool = False,
):
    """
    Serves a stored media file cleanly from S3-compatible object storage or local MEDIA_ROOT.
    Supports HTTP Range requests and strict private/no-store caching for protected files.
    """
    guessed_type = content_type or mimetypes.guess_type(storage_key)[0] or 'application/octet-stream'
    if no_store:
        cache_hdr = 'private, no-store, no-cache, must-revalidate, max-age=0'
    elif is_private:
        cache_hdr = f'private, max-age={cache_seconds}'
    else:
        cache_hdr = f'public, max-age={cache_seconds}'

    if is_object_storage_enabled():
        try:
            client = get_s3_client()
            target_bucket = bucket_name or settings.S3_BUCKET_NAME
            get_kwargs = {'Bucket': target_bucket, 'Key': storage_key}
            if range_header and range_header.strip().lower().startswith('bytes='):
                get_kwargs['Range'] = range_header.strip()
            obj = client.get_object(**get_kwargs)
            body = obj['Body']
            is_partial = bool(obj.get('ContentRange'))
            resp = StreamingHttpResponse(
                body.iter_chunks(chunk_size=65536),
                status=206 if is_partial else 200,
                content_type=obj.get('ContentType') or guessed_type,
            )
            if obj.get('ContentLength') is not None:
                resp['Content-Length'] = str(obj['ContentLength'])
            if obj.get('ContentRange'):
                resp['Content-Range'] = str(obj['ContentRange'])
            resp['Accept-Ranges'] = 'bytes'
            resp['Cache-Control'] = cache_hdr
            if content_disposition:
                resp['Content-Disposition'] = content_disposition
            if is_private or no_store:
                resp['X-Content-Type-Options'] = 'nosniff'
            if no_store:
                resp['Pragma'] = 'no-cache'
            return resp
        except Exception as exc:
            # Allow seamless read fallback if file exists on local volume during migration
            local_fallback = resolve_safe_local_path(storage_key)
            if local_fallback and os.path.isfile(local_fallback):
                return _build_local_file_response(
                    local_fallback,
                    guessed_type,
                    cache_seconds,
                    range_header=range_header,
                    cache_control_override=cache_hdr,
                    content_disposition=content_disposition,
                    nosniff=bool(is_private or no_store),
                )
            raise Http404("Media binary not found.") from exc

    local_path = resolve_safe_local_path(storage_key)
    if not local_path or not os.path.isfile(local_path):
        raise Http404("Media file not found.")
    return _build_local_file_response(
        local_path,
        guessed_type,
        cache_seconds,
        range_header=range_header,
        cache_control_override=cache_hdr,
        content_disposition=content_disposition,
        nosniff=bool(is_private or no_store),
    )


def open_private_storage_response(
    storage_key: str,
    content_type: Optional[str] = None,
    filename: str = 'document',
    bucket_name: Optional[str] = None,
    inline: bool = False,
):
    """Serves highly sensitive private documents with strict no-store, nosniff, and sandbox CSP headers."""
    safe_name = os.path.basename(filename or 'document').replace('"', '')
    disp = f"{'inline' if inline else 'attachment'}; filename=\"{safe_name}\""
    resp = open_storage_response(
        storage_key=storage_key,
        content_type=content_type or 'application/octet-stream',
        bucket_name=bucket_name,
        content_disposition=disp,
        is_private=True,
        no_store=True,
    )
    resp['Content-Security-Policy'] = "default-src 'none'; sandbox"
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

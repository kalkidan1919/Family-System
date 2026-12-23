import hashlib
import os
import uuid
from typing import Any, Dict, Tuple
from django.conf import settings
from django.db import models, transaction
from django.db.models import Count, Sum

from apps.families.models import Family
from apps.families.models import Family as _FamilyModel
from apps.media_storage.models import MediaAsset

# Allowed MIME types
ALLOWED_MIME_TYPES = {
    'image/jpeg': MediaAsset.MediaType.IMAGE,
    'image/jpg': MediaAsset.MediaType.IMAGE,
    'image/png': MediaAsset.MediaType.IMAGE,
    'image/webp': MediaAsset.MediaType.IMAGE,
    'image/heic': MediaAsset.MediaType.IMAGE,
    'video/mp4': MediaAsset.MediaType.VIDEO,
    'video/quicktime': MediaAsset.MediaType.VIDEO,
    'video/webm': MediaAsset.MediaType.VIDEO,
    'audio/mpeg': MediaAsset.MediaType.AUDIO,
    'audio/mp3': MediaAsset.MediaType.AUDIO,
    'audio/wav': MediaAsset.MediaType.AUDIO,
    'audio/aac': MediaAsset.MediaType.AUDIO,
    'audio/x-m4a': MediaAsset.MediaType.AUDIO,
    'audio/mp4': MediaAsset.MediaType.AUDIO,
    'audio/webm': MediaAsset.MediaType.AUDIO,
    'audio/ogg': MediaAsset.MediaType.AUDIO,
    'application/pdf': MediaAsset.MediaType.DOCUMENT,
}

EXT_TO_MIME = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'heic': 'image/heic',
    'mp4': 'video/mp4',
    'mov': 'video/quicktime',
    'webm': 'video/webm',
    'ogg': 'audio/ogg',
    'mp3': 'audio/mpeg',
    'wav': 'audio/wav',
    'aac': 'audio/aac',
    'm4a': 'audio/x-m4a',
    'pdf': 'application/pdf',
}

MAX_FILE_SIZES = {
    MediaAsset.MediaType.IMAGE: 50 * 1024 * 1024,      # 50 MB
    MediaAsset.MediaType.VIDEO: 500 * 1024 * 1024,     # 500 MB
    MediaAsset.MediaType.AUDIO: 100 * 1024 * 1024,     # 100 MB
    MediaAsset.MediaType.DOCUMENT: 25 * 1024 * 1024,   # 25 MB
}

DEFAULT_FAMILY_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024 * 1024  # 5 GB fallback if Free plan unseeded


def get_effective_storage_limit_bytes(family: Family) -> int:
    """
    Single source of truth for workspace storage quota:
    1. Explicit administrative/workspace override in family.settings['storage_limit_bytes'] (if > 0)
    2. Active FamilySubscription plan's storage_limit_bytes
    3. Seeded Free Heritage plan storage_limit_bytes
    4. DEFAULT_FAMILY_STORAGE_LIMIT_BYTES fallback
    """
    if isinstance(family.settings, dict) and family.settings.get('storage_limit_bytes'):
        try:
            override = int(family.settings['storage_limit_bytes'])
            if override > 0:
                return override
        except (TypeError, ValueError):
            pass

    subscription = getattr(family, 'subscription', None)
    if subscription and subscription.is_active_subscription and subscription.plan_id:
        return int(subscription.plan.storage_limit_bytes)

    from apps.subscriptions.models import Plan
    free_plan = Plan.objects.filter(slug='free-heritage').first()
    if free_plan:
        return int(free_plan.storage_limit_bytes)

    return DEFAULT_FAMILY_STORAGE_LIMIT_BYTES


def get_family_storage_usage_bytes(family: Family) -> int:
    return (
        MediaAsset.objects.filter(
            family=family, processing_status=MediaAsset.ProcessingStatus.READY
        ).aggregate(total=Sum('file_size_bytes'))['total']
        or 0
    )


def validate_file_specs(mime_type: str, file_size_bytes: int, file_name: str = "") -> Tuple[bool, str, str]:
    """Validates MIME type (with extension fallback) and per-category file size limits."""
    normalized_mime = (mime_type or '').lower().strip()
    if (not normalized_mime or normalized_mime == 'application/octet-stream') and '.' in (file_name or ''):
        ext = file_name.rsplit('.', 1)[-1].lower()
        normalized_mime = EXT_TO_MIME.get(ext, normalized_mime)

    media_type = ALLOWED_MIME_TYPES.get(normalized_mime)
    if not media_type:
        return (
            False,
            f"Unsupported file type '{mime_type}'. Supported: JPEG, PNG, WEBP, MP4, MOV, MP3, WAV, PDF.",
            "",
        )

    if file_size_bytes < 0:
        return False, "Invalid file size.", ""

    max_size = MAX_FILE_SIZES.get(media_type, 25 * 1024 * 1024)
    if file_size_bytes > max_size:
        max_mb = max_size // (1024 * 1024)
        return False, f"File size exceeds maximum allowed of {max_mb}MB for {media_type}.", ""

    return True, "", media_type


def check_family_storage_quota(family: Family, incoming_bytes: int) -> Tuple[bool, str]:
    """Checks whether the workspace has enough available storage quota under its effective limit."""
    total_used = get_family_storage_usage_bytes(family)
    storage_limit = get_effective_storage_limit_bytes(family)

    if (total_used + max(0, int(incoming_bytes))) > storage_limit:
        used_mb = round(total_used / (1024 * 1024), 2)
        limit_mb = round(storage_limit / (1024 * 1024), 2)
        return (
            False,
            f"Family workspace storage quota exceeded ({used_mb} MB used of {limit_mb} MB limit). Upgrade plan to expand storage capacity.",
        )

    return True, ""


def create_media_upload_intent(
    family: Family,
    file_name: str,
    mime_type: str,
    file_size_bytes: int,
    user=None,
    is_quarantined: bool = False,
) -> Dict[str, Any]:
    """
    Validates file specs, checks storage quota, generates private key,
    and returns upload parameters with MediaAsset metadata.
    """
    valid, err, media_type = validate_file_specs(mime_type, file_size_bytes, file_name=file_name)
    if not valid:
        raise ValueError(err)

    quota_ok, quota_err = check_family_storage_quota(family, file_size_bytes)
    if not quota_ok:
        raise ValueError(quota_err)

    ext = file_name.split('.')[-1].lower() if '.' in file_name else 'bin'
    asset_id = uuid.uuid4()
    storage_key = f"families/{family.id}/media/{asset_id.hex}.{ext}"

    upload_url = f"/api/v1/families/by-slug/{family.slug}/media/upload/"
    public_url = f"/api/v1/families/by-slug/{family.slug}/media/{asset_id}/file/"
    thumbnail_url = public_url if media_type == MediaAsset.MediaType.IMAGE else ""

    media_asset = MediaAsset.objects.create(
        id=asset_id,
        family=family,
        uploaded_by=user,
        media_type=media_type,
        file_name=file_name,
        mime_type=mime_type,
        file_size_bytes=file_size_bytes,
        storage_key=storage_key,
        public_url=public_url,
        thumbnail_url=thumbnail_url,
        processing_status=MediaAsset.ProcessingStatus.PENDING,
        is_quarantined=is_quarantined,
    )

    return {
        "media_asset_id": str(media_asset.id),
        "upload_url": upload_url,
        "storage_key": storage_key,
        "public_url": public_url,
        "thumbnail_url": thumbnail_url,
        "media_type": media_type,
    }


def save_uploaded_media_file(
    family: Family,
    file_obj,
    user=None,
    is_quarantined: bool = False,
) -> MediaAsset:
    """
    Saves an actual uploaded binary file to local MEDIA_ROOT storage, enforces workspace quota
    atomically, computes SHA-256 checksum & real byte count, and persists a READY MediaAsset.
    """
    file_name = os.path.basename(getattr(file_obj, 'name', 'upload.bin'))
    mime_type = getattr(file_obj, 'content_type', '') or 'application/octet-stream'
    declared_size = int(getattr(file_obj, 'size', 0) or 0)

    valid, err, media_type = validate_file_specs(mime_type, declared_size, file_name=file_name)
    if not valid:
        raise ValueError(err)

    ext = file_name.rsplit('.', 1)[-1].lower() if '.' in file_name else 'bin'
    asset_id = uuid.uuid4()
    storage_key = f"vault/{family.id}/{asset_id.hex}.{ext}"

    from apps.media_storage.object_store import get_active_storage_bucket_label, put_storage_object, delete_storage_object

    with transaction.atomic():
        # Lock family row briefly to prevent concurrent uploads racing past quota
        locked_family = _FamilyModel.objects.select_for_update().get(id=family.id)
        quota_ok, quota_err = check_family_storage_quota(locked_family, declared_size)
        if not quota_ok:
            raise ValueError(quota_err)

        checksum_hex, actual_bytes = put_storage_object(storage_key, file_obj, content_type=mime_type)
        try:
            # Re-verify actual written bytes against quota
            quota_ok_after, quota_err_after = check_family_storage_quota(locked_family, actual_bytes)
            if not quota_ok_after:
                raise ValueError(quota_err_after)
        except Exception:
            delete_storage_object(storage_key)
            raise

        file_url = f"/api/v1/families/by-slug/{family.slug}/media/{asset_id}/file/"
        thumb_url = file_url if media_type == MediaAsset.MediaType.IMAGE else ""

        media_asset = MediaAsset.objects.create(
            id=asset_id,
            family=locked_family,
            uploaded_by=user,
            media_type=media_type,
            file_name=file_name[:255],
            mime_type=mime_type[:120],
            file_size_bytes=actual_bytes,
            storage_key=storage_key,
            storage_bucket=get_active_storage_bucket_label(),
            public_url=file_url,
            thumbnail_url=thumb_url,
            checksum_sha256=checksum_hex,
            processing_status=MediaAsset.ProcessingStatus.READY,
            is_quarantined=is_quarantined,
        )

    emit_storage_threshold_notifications(family, actor=user)
    return media_asset


def record_person_photo_asset(
    family: Family,
    filename: str,
    mime_type: str,
    file_size_bytes: int,
    checksum_sha256: str,
    photo_url: str,
    user=None,
) -> MediaAsset:
    """Tracks a person profile photo in the unified MediaAsset ledger."""
    from apps.media_storage.object_store import get_active_storage_bucket_label

    asset = MediaAsset.objects.create(
        family=family,
        uploaded_by=user,
        media_type=MediaAsset.MediaType.IMAGE,
        file_name=filename[:255],
        mime_type=mime_type[:120],
        file_size_bytes=file_size_bytes,
        storage_key=f"person_photos/{family.id}/{filename}",
        storage_bucket=get_active_storage_bucket_label(),
        public_url=photo_url,
        thumbnail_url=photo_url,
        checksum_sha256=checksum_sha256,
        processing_status=MediaAsset.ProcessingStatus.READY,
    )
    emit_storage_threshold_notifications(family, actor=user)
    return asset


def record_cover_photo_asset(
    family: Family,
    storage_key: str,
    filename: str,
    mime_type: str,
    file_size_bytes: int,
    checksum_sha256: str,
    public_url: str,
    user=None,
) -> MediaAsset:
    """Tracks a workspace or event cover image in the unified MediaAsset ledger."""
    from apps.media_storage.object_store import get_active_storage_bucket_label

    asset = MediaAsset.objects.create(
        family=family,
        uploaded_by=user,
        media_type=MediaAsset.MediaType.IMAGE,
        file_name=filename[:255],
        mime_type=mime_type[:120],
        file_size_bytes=file_size_bytes,
        storage_key=storage_key,
        storage_bucket=get_active_storage_bucket_label(),
        public_url=public_url,
        thumbnail_url=public_url,
        checksum_sha256=checksum_sha256,
        processing_status=MediaAsset.ProcessingStatus.READY,
    )
    emit_storage_threshold_notifications(family, actor=user)
    return asset


def delete_storage_asset_by_url(family: Family, raw_url: str, expected_prefix: str = '') -> bool:
    """Removes a MediaAsset (or raw file under expected_prefix) matching a relative media URL."""
    cleaned = (raw_url or '').strip()
    if not cleaned:
        return False

    asset = MediaAsset.objects.filter(family=family, public_url=cleaned).first()
    if asset:
        if hasattr(asset, 'memories') and asset.memories.exists():
            return False
        return delete_media_asset_and_file(asset)

    if expected_prefix and '/' in cleaned:
        from apps.media_storage.object_store import delete_storage_object
        slug_parts = [p for p in cleaned.split('/') if p]
        if slug_parts:
            filename = slug_parts[-1]
            delete_storage_object(f"{expected_prefix.rstrip('/')}/{family.id}/{filename}")
            return True
    return False


def emit_storage_threshold_notifications(family: Family, actor=None) -> int:
    """
    Checks current family storage usage against its effective quota and emits
    deduplicated notifications to Family Owners, Legacy Stewards, and Admins at 80%, 90%, and 100%.
    """
    from datetime import timedelta
    from django.utils import timezone
    from apps.families.models import FamilyRole
    from apps.notifications.models import Notification
    from apps.notifications.services import notify_family_members

    limit_bytes = get_effective_storage_limit_bytes(family)
    if limit_bytes <= 0:
        return 0

    used_bytes = get_family_storage_usage_bytes(family)
    pct = (used_bytes / limit_bytes) * 100.0
    if pct < 80.0:
        return 0

    if pct >= 100.0:
        tier_label = '100%'
        title = "Storage Quota Reached (100% Full)"
        description = (
            f"Your family workspace '{family.name}' has reached its storage limit "
            f"({round(used_bytes / (1024 * 1024), 2)} MB / {round(limit_bytes / (1024 * 1024), 2)} MB). "
            "New uploads are paused until you upgrade your plan or clear unused files."
        )
    elif pct >= 90.0:
        tier_label = '90%'
        title = "Critical Storage Warning (90% Used)"
        description = (
            f"Your family workspace '{family.name}' is at {round(pct, 1)}% storage capacity. "
            "Consider upgrading your subscription plan or freeing up trash files soon."
        )
    else:
        tier_label = '80%'
        title = "Storage Quota Nearing Limit (80% Used)"
        description = (
            f"Your family workspace '{family.name}' has used {round(pct, 1)}% of its storage allowance. "
            "Review your storage analytics or upgrade plans before uploads pause."
        )

    cutoff = timezone.now() - timedelta(hours=24)
    already_sent = Notification.objects.filter(
        family=family,
        category=Notification.Category.STORAGE,
        title__contains=tier_label,
        created_at__gte=cutoff,
    ).exists()
    if already_sent:
        return 0

    return notify_family_members(
        family=family,
        title=title,
        description=description,
        category=Notification.Category.STORAGE,
        actor=actor,
        action_url=f"/{family.slug}/billing/storage",
        role_codes=[
            FamilyRole.SystemRole.OWNER,
            FamilyRole.SystemRole.LEGACY_STEWARD,
            FamilyRole.SystemRole.ADMIN,
        ],
    )


def resolve_local_media_path(storage_key: str) -> str | None:
    """Safely resolves a local file path inside settings.MEDIA_ROOT, preventing path traversal."""
    media_root = os.path.abspath(str(settings.MEDIA_ROOT))
    candidate = os.path.abspath(os.path.join(media_root, storage_key))
    if not candidate.startswith(media_root + os.sep):
        return None
    return candidate


def delete_media_asset_and_file(media_asset: MediaAsset) -> bool:
    """Deletes a MediaAsset record and removes its binary object from storage."""
    if not media_asset:
        return False
    from apps.media_storage.object_store import delete_storage_object
    storage_key = media_asset.storage_key
    with transaction.atomic():
        media_asset.delete()
    delete_storage_object(storage_key)
    return True


def reconcile_platform_storage() -> Dict[str, Any]:
    """
    Reconciles MediaAsset metadata against physical files on disk under MEDIA_ROOT
    or configured S3/R2/Supabase object storage.
    """
    from apps.media_storage.object_store import object_exists_and_size

    verified = 0
    size_corrected = 0
    missing_marked_failed = 0

    tracked_assets = MediaAsset.objects.filter(
        models.Q(storage_key__startswith='vault/')
        | models.Q(storage_key__startswith='memories/')
        | models.Q(storage_key__startswith='person_photos/')
        | models.Q(storage_key__startswith='event_covers/')
        | models.Q(storage_key__startswith='family_covers/')
    )

    for asset in tracked_assets:
        exists, disk_size = object_exists_and_size(asset.storage_key, bucket_name=asset.storage_bucket)
        if not exists:
            if asset.processing_status == MediaAsset.ProcessingStatus.READY:
                asset.processing_status = MediaAsset.ProcessingStatus.FAILED
                asset.save(update_fields=['processing_status', 'updated_at'])
                missing_marked_failed += 1
            continue

        if asset.file_size_bytes != disk_size:
            asset.file_size_bytes = disk_size
            asset.save(update_fields=['file_size_bytes', 'updated_at'])
            size_corrected += 1
        elif asset.processing_status == MediaAsset.ProcessingStatus.READY:
            verified += 1

    return {
        "verified_local_files": verified,
        "size_corrected": size_corrected,
        "missing_marked_failed": missing_marked_failed,
    }


def get_platform_storage_overview() -> Dict[str, Any]:
    """Returns unified platform-wide and per-workspace storage accounting."""
    ready_qs = MediaAsset.objects.filter(processing_status=MediaAsset.ProcessingStatus.READY)
    total_bytes = ready_qs.aggregate(total=Sum('file_size_bytes'))['total'] or 0

    by_type_rows = ready_qs.values('media_type').annotate(count=Count('id'), size=Sum('file_size_bytes'))
    by_type = {
        "IMAGE": {"count": 0, "size_bytes": 0, "size_mb": 0.0},
        "VIDEO": {"count": 0, "size_bytes": 0, "size_mb": 0.0},
        "AUDIO": {"count": 0, "size_bytes": 0, "size_mb": 0.0},
        "DOCUMENT": {"count": 0, "size_bytes": 0, "size_mb": 0.0},
    }
    for row in by_type_rows:
        mtype = row['media_type']
        sz = row['size'] or 0
        if mtype in by_type:
            by_type[mtype] = {
                "count": row['count'],
                "size_bytes": sz,
                "size_mb": round(sz / (1024 * 1024), 2),
            }

    families = Family.objects.select_related('subscription', 'subscription__plan').order_by('name')
    per_family_usage = {
        row['family_id']: row['total'] or 0
        for row in ready_qs.values('family_id').annotate(total=Sum('file_size_bytes'))
    }
    per_family_counts = {
        row['family_id']: row['cnt']
        for row in ready_qs.values('family_id').annotate(cnt=Count('id'))
    }

    workspaces = []
    for fam in families:
        used_bytes = per_family_usage.get(fam.id, 0)
        limit_bytes = get_effective_storage_limit_bytes(fam)
        pct = round((used_bytes / max(limit_bytes, 1)) * 100, 2)
        workspaces.append({
            "family_id": str(fam.id),
            "family_name": fam.name,
            "family_slug": fam.slug,
            "status": fam.status,
            "file_count": per_family_counts.get(fam.id, 0),
            "used_bytes": used_bytes,
            "used_mb": round(used_bytes / (1024 * 1024), 2),
            "used_gb": round(used_bytes / (1024 * 1024 * 1024), 4),
            "limit_bytes": limit_bytes,
            "limit_gb": round(limit_bytes / (1024 * 1024 * 1024), 2),
            "usage_percentage": min(pct, 100.0),
            "near_limit": pct >= 80.0,
        })

    return {
        "total_files": ready_qs.count(),
        "total_bytes": total_bytes,
        "total_mb": round(total_bytes / (1024 * 1024), 2),
        "total_gb": round(total_bytes / (1024 * 1024 * 1024), 4),
        "by_type": by_type,
        "workspaces": workspaces,
    }

from django.core.management.base import BaseCommand
from apps.media_storage.models import MediaAsset


class Command(BaseCommand):
    help = (
        "Safely uploads existing local MEDIA_ROOT files into configured S3-compatible object storage "
        "without deleting local copies or overwriting existing records."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--apply',
            action='store_true',
            help='Execute uploads and update MediaAsset.storage_bucket. Defaults to dry-run.',
        )

    def handle(self, *args, **options):
        import os
        from django.conf import settings
        from apps.media_storage.object_store import (
            is_object_storage_enabled,
            put_storage_object,
            resolve_safe_local_path,
        )

        apply_changes = bool(options.get('apply'))
        if not is_object_storage_enabled():
            self.stderr.write(
                self.style.ERROR(
                    "S3 object storage is not enabled. Set STORAGE_BACKEND=s3, S3_BUCKET_NAME, "
                    "S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY before migrating."
                )
            )
            return

        media_root = os.path.abspath(str(settings.MEDIA_ROOT))
        if not os.path.isdir(media_root):
            self.stdout.write("No local MEDIA_ROOT directory found; nothing to migrate.")
            return

        uploaded = 0
        skipped = 0
        for root, _, files in os.walk(media_root):
            for fname in files:
                full_path = os.path.join(root, fname)
                rel_key = os.path.relpath(full_path, media_root).replace('\\', '/')
                if not resolve_safe_local_path(rel_key):
                    skipped += 1
                    continue
                if apply_changes:
                    with open(full_path, 'rb') as fp:
                        put_storage_object(rel_key, fp)
                    MediaAsset.objects.filter(storage_key=rel_key).update(
                        storage_bucket=settings.S3_BUCKET_NAME
                    )
                uploaded += 1
                self.stdout.write(f"{'UPLOADED' if apply_changes else 'DRY-RUN'}: {rel_key}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Media migration {'completed' if apply_changes else 'previewed'}: "
                f"{uploaded} file(s), {skipped} skipped."
            )
        )

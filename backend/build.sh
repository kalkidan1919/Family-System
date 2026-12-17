#!/usr/bin/env bash
set -o errexit

echo "==> Installing Python dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo "==> Collecting static files..."
python manage.py collectstatic --noinput

echo "==> Applying safe, additive Django database migrations..."
python manage.py migrate --noinput

echo "==> Verifying Django deployment configuration..."
python manage.py check

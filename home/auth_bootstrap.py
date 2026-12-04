"""Create the LAN operator user from env if configured."""
import logging

from django.conf import settings
from django.contrib.auth import get_user_model

logger = logging.getLogger(__name__)


def ensure_operator():
    username = getattr(settings, "VRITTI_OPERATOR_USERNAME", "") or ""
    password = getattr(settings, "VRITTI_OPERATOR_PASSWORD", "") or ""
    if not username or not password:
        return
    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=username,
        defaults={"is_staff": True, "is_superuser": False},
    )
    user.set_password(password)
    if not user.is_active:
        user.is_active = True
    user.save()
    if created:
        logger.info("Created operator user %s", username)

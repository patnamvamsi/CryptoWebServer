from django.apps import AppConfig


class HomeConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'home'

    def ready(self):
        try:
            from home.auth_bootstrap import ensure_operator
            ensure_operator()
        except Exception:
            # Tables may not exist yet during migrate.
            pass

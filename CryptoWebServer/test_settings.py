"""Settings for the test suite: SQLite and in-memory services, no platform database."""
import os

# Set before the base settings load the .env files, which never override these.
os.environ.setdefault('SECRET_KEY', 'test-only-secret-key-not-used-anywhere-else')
os.environ['VRITTI_OPERATOR_USERNAME'] = ''
os.environ['VRITTI_OPERATOR_PASSWORD'] = ''

from CryptoWebServer.settings import *  # noqa: E402,F401,F403

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
CHANNEL_LAYERS = {'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'}}
SERVICE_API_KEY = 'service-secret-key'
TA_ENGINE = 'http://ta.test'
DECISION_ENGINE_URL = 'http://de.test'
ALLOWED_HOSTS = ['testserver', 'localhost']

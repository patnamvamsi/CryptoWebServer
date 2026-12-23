"""
WebSocket consumers for real-time price updates.

These consumers receive ticker data from Kafka (published by CryptoMarketData service)
and forward it to connected frontend clients via WebSocket.

Architecture:
    CryptoMarketData → Kafka → KafkaConsumerManager → Django Channels Consumer → WebSocket → Frontend
"""

import json
import asyncio
import time
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.exceptions import StopConsumer
from django.conf import settings
import logging

from home.kafka_consumer import get_kafka_consumer_manager

REDIS_FALLBACK_AFTER = 5.0
REDIS_POLL_EVERY = 1.0


def _redis_last(venue: str, symbol: str):
    """Sync Redis GET for last price. Returns a ticker-shaped dict or None."""
    try:
        import redis as redis_lib
        host = getattr(settings, "REDIS_HOST", None)
        if not host:
            return None
        client = redis_lib.Redis(
            host=host,
            port=int(getattr(settings, "REDIS_PORT", 6379)),
            db=int(getattr(settings, "REDIS_DB", 0)),
            decode_responses=True,
            socket_connect_timeout=1,
            socket_timeout=1,
        )
        raw = client.get(f"price:{venue}:{symbol.upper()}")
        if not raw:
            return None
        data = json.loads(raw) if isinstance(raw, str) and raw[:1] == "{" else {"price": float(raw)}
        data.setdefault("exchange", venue)
        data.setdefault("symbol", symbol.upper())
        data.setdefault("source", "redis")
        return data
    except Exception as exc:
        logger.warning("Redis last-price fallback failed for %s %s: %s", venue, symbol, exc)
        return None

logger = logging.getLogger(__name__)


class BinancePriceConsumer(AsyncWebsocketConsumer):
    """
    WebSocket consumer for Binance real-time price updates from Kafka.

    Frontend connects to: ws://localhost:8000/ws/prices/binance/
    Receives data from Kafka (published by CryptoMarketData service).
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.subscribed_symbols = set()
        self.kafka_manager = None
        self.loop = None
        self._last_kafka_ts = 0.0
        self._poll_task = None

    async def connect(self):
        """Accept WebSocket connection from frontend."""
        await self.accept()

        # Store reference to the event loop
        self.loop = asyncio.get_event_loop()

        # Get Kafka consumer manager
        self.kafka_manager = get_kafka_consumer_manager()

        # Ensure Kafka consumer is started
        if not self.kafka_manager.running:
            self.kafka_manager.start()

        self._last_kafka_ts = time.monotonic()
        self._poll_task = asyncio.create_task(self._redis_fallback_loop("binance"))
        logger.info("Binance WebSocket consumer connected (Kafka + Redis fallback)")

    async def disconnect(self, close_code):
        """Handle WebSocket disconnection."""
        # Unsubscribe from all symbols
        if self.kafka_manager:
            for symbol in list(self.subscribed_symbols):
                self.kafka_manager.unsubscribe(symbol, self._kafka_callback)

        self.subscribed_symbols.clear()
        if self._poll_task:
            self._poll_task.cancel()
        logger.info(f"Binance WebSocket consumer disconnected: {close_code}")

    async def receive(self, text_data):
        """
        Receive messages from frontend WebSocket.

        Expected message format:
        {
            "action": "subscribe" | "unsubscribe",
            "symbols": ["BTCUSDT", "ETHUSDT", ...]
        }
        """
        try:
            data = json.loads(text_data)
            action = data.get('action')
            symbols = data.get('symbols', [])

            if action == 'subscribe':
                await self.subscribe_symbols(symbols)
            elif action == 'unsubscribe':
                await self.unsubscribe_symbols(symbols)
            else:
                await self.send(text_data=json.dumps({
                    'error': f'Unknown action: {action}'
                }))

        except json.JSONDecodeError as e:
            await self.send(text_data=json.dumps({
                'error': f'Invalid JSON: {str(e)}'
            }))
        except Exception as e:
            logger.error(f"Error in receive: {str(e)}")
            await self.send(text_data=json.dumps({
                'error': str(e)
            }))

    async def subscribe_symbols(self, symbols):
        """
        Subscribe to Kafka topics for given symbols.

        Args:
            symbols: List of trading pair symbols (e.g., ['BTCUSDT', 'ETHUSDT'])
        """
        for symbol in symbols:
            symbol_upper = symbol.upper()
            if symbol_upper not in self.subscribed_symbols:
                self.subscribed_symbols.add(symbol_upper)

                # Subscribe to Kafka topic via manager
                self.kafka_manager.subscribe(symbol_upper, self._kafka_callback)

        await self.send(text_data=json.dumps({
            'status': 'subscribed',
            'symbols': list(self.subscribed_symbols)
        }))

        logger.info(f"Subscribed to {len(self.subscribed_symbols)} symbols via Kafka")

    async def unsubscribe_symbols(self, symbols):
        """
        Unsubscribe from Kafka topics for given symbols.

        Args:
            symbols: List of trading pair symbols to unsubscribe from
        """
        for symbol in symbols:
            symbol_upper = symbol.upper()
            if symbol_upper in self.subscribed_symbols:
                self.subscribed_symbols.remove(symbol_upper)

                # Unsubscribe from Kafka topic
                self.kafka_manager.unsubscribe(symbol_upper, self._kafka_callback)

        await self.send(text_data=json.dumps({
            'status': 'unsubscribed',
            'symbols': symbols
        }))

        logger.info(f"Unsubscribed from {len(symbols)} symbols")

    def _kafka_callback(self, symbol: str, data: dict):
        """
        Callback function called by Kafka consumer when a message is received.

        This runs in the Kafka consumer thread, so we need to use asyncio to send
        the message to the WebSocket (which runs in the async event loop).

        Args:
            symbol: Trading pair symbol
            data: Ticker data from Kafka
        """
        try:
            # Schedule the send_price_update coroutine on the event loop
            if self.loop:
                asyncio.run_coroutine_threadsafe(
                    self.send_price_update(data),
                    self.loop
                )
        except Exception as e:
            logger.error(f"Error in Kafka callback for {symbol}: {e}")

    async def send_price_update(self, data: dict):
        """
        Send price update to WebSocket client.

        Args:
            data: Ticker data dictionary
        """
        self._last_kafka_ts = time.monotonic()
        try:
            await self.send(text_data=json.dumps(data))
        except Exception as e:
            logger.error(f"Error sending price update: {e}")

    async def _redis_fallback_loop(self, venue: str):
        """If Kafka is quiet for 5s, poll Redis last prices for subscribed symbols."""
        try:
            while True:
                await asyncio.sleep(REDIS_POLL_EVERY)
                if time.monotonic() - self._last_kafka_ts < REDIS_FALLBACK_AFTER:
                    continue
                for symbol in list(self.subscribed_symbols):
                    data = await asyncio.get_event_loop().run_in_executor(
                        None, _redis_last, venue, symbol
                    )
                    if data:
                        await self.send(text_data=json.dumps(data))
        except asyncio.CancelledError:
            return


class ZerodhaPriceConsumer(AsyncWebsocketConsumer):
    """WebSocket consumer for Zerodha last prices (Redis `price:zerodha:{SYM}`)."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.subscribed_symbols = set()
        self._poll_task = None

    async def connect(self):
        await self.accept()
        self._poll_task = asyncio.create_task(self._poll_loop())
        logger.info("Zerodha WebSocket consumer connected (Redis last-price)")

    async def disconnect(self, close_code):
        if self._poll_task:
            self._poll_task.cancel()
        self.subscribed_symbols.clear()
        logger.info(f"Zerodha WebSocket consumer disconnected: {close_code}")

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
            action = data.get("action")
            symbols = [s.upper() for s in data.get("symbols", [])]
            if action == "subscribe":
                self.subscribed_symbols.update(symbols)
                await self.send(text_data=json.dumps({
                    "status": "subscribed",
                    "symbols": list(self.subscribed_symbols),
                    "source": "redis",
                }))
            elif action == "unsubscribe":
                for s in symbols:
                    self.subscribed_symbols.discard(s)
                await self.send(text_data=json.dumps({
                    "status": "unsubscribed",
                    "symbols": symbols,
                }))
        except Exception as e:
            await self.send(text_data=json.dumps({"error": str(e)}))

    async def _poll_loop(self):
        try:
            while True:
                await asyncio.sleep(REDIS_POLL_EVERY)
                for symbol in list(self.subscribed_symbols):
                    data = await asyncio.get_event_loop().run_in_executor(
                        None, _redis_last, "zerodha", symbol
                    )
                    if data:
                        await self.send(text_data=json.dumps(data))
        except asyncio.CancelledError:
            return


class AllPricesConsumer(AsyncWebsocketConsumer):
    """
    WebSocket consumer for all exchanges (Binance + Zerodha).

    Frontend connects to: ws://localhost:8000/ws/prices/all/

    Note: Currently only supports Binance. Zerodha support coming soon.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.subscribed_symbols = set()
        self.kafka_manager = None
        self.loop = None

    async def connect(self):
        """Accept WebSocket connection from frontend."""
        await self.accept()

        # Store reference to the event loop
        self.loop = asyncio.get_event_loop()

        # Get Kafka consumer manager
        self.kafka_manager = get_kafka_consumer_manager()

        # Ensure Kafka consumer is started
        if not self.kafka_manager.running:
            self.kafka_manager.start()

        logger.info("All exchanges WebSocket consumer connected (Binance via Kafka)")

    async def disconnect(self, close_code):
        """Handle WebSocket disconnection."""
        # Unsubscribe from all symbols
        if self.kafka_manager:
            for symbol in list(self.subscribed_symbols):
                self.kafka_manager.unsubscribe(symbol, self._kafka_callback)

        self.subscribed_symbols.clear()
        logger.info(f"All exchanges WebSocket consumer disconnected: {close_code}")

    async def receive(self, text_data):
        """
        Receive messages from frontend WebSocket.

        Expected message format:
        {
            "action": "subscribe" | "unsubscribe",
            "symbols": ["BTCUSDT", "ETHUSDT", ...],
            "exchange": "binance" | "zerodha" | "all"  (optional, default: "binance")
        }
        """
        try:
            data = json.loads(text_data)
            action = data.get('action')
            symbols = data.get('symbols', [])
            exchange = data.get('exchange', 'binance')

            if exchange == 'zerodha':
                await self.send(text_data=json.dumps({
                    'error': 'Zerodha ticker streaming not yet implemented'
                }))
                return

            if action == 'subscribe':
                await self.subscribe_symbols(symbols)
            elif action == 'unsubscribe':
                await self.unsubscribe_symbols(symbols)
            else:
                await self.send(text_data=json.dumps({
                    'error': f'Unknown action: {action}'
                }))

        except json.JSONDecodeError as e:
            await self.send(text_data=json.dumps({
                'error': f'Invalid JSON: {str(e)}'
            }))
        except Exception as e:
            logger.error(f"Error in receive: {str(e)}")
            await self.send(text_data=json.dumps({
                'error': str(e)
            }))

    async def subscribe_symbols(self, symbols):
        """Subscribe to Kafka topics for given symbols."""
        for symbol in symbols:
            symbol_upper = symbol.upper()
            if symbol_upper not in self.subscribed_symbols:
                self.subscribed_symbols.add(symbol_upper)
                self.kafka_manager.subscribe(symbol_upper, self._kafka_callback)

        await self.send(text_data=json.dumps({
            'status': 'subscribed',
            'symbols': list(self.subscribed_symbols)
        }))

    async def unsubscribe_symbols(self, symbols):
        """Unsubscribe from Kafka topics for given symbols."""
        for symbol in symbols:
            symbol_upper = symbol.upper()
            if symbol_upper in self.subscribed_symbols:
                self.subscribed_symbols.remove(symbol_upper)
                self.kafka_manager.unsubscribe(symbol_upper, self._kafka_callback)

        await self.send(text_data=json.dumps({
            'status': 'unsubscribed',
            'symbols': symbols
        }))

    def _kafka_callback(self, symbol: str, data: dict):
        """Callback function called by Kafka consumer when a message is received."""
        try:
            if self.loop:
                asyncio.run_coroutine_threadsafe(
                    self.send_price_update(data),
                    self.loop
                )
        except Exception as e:
            logger.error(f"Error in Kafka callback for {symbol}: {e}")

    async def send_price_update(self, data: dict):
        """Send price update to WebSocket client."""
        try:
            await self.send(text_data=json.dumps(data))
        except Exception as e:
            logger.error(f"Error sending price update: {e}")

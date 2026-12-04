# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

CryptoWebServer is a Django-based cryptocurrency algorithmic trading platform with multi-broker support (Binance and Zerodha). It features a React frontend for portfolio management, backtesting capabilities via an external CryptoTAEngine microservice, and integration with a TimescaleDB database for market data.

## Architecture

### Microservices Architecture

This is the web server component of a larger microservices ecosystem:

- **CryptoWebServer** (this repository): Main web UI and API gateway
- **CryptoTAEngine** (external): Technical analysis and backtesting engine (accessed via `settings.TA_ENGINE`)
- **CryptoMarketData** (external): Market data collection and storage in TimescaleDB
- **TimescaleDB**: Shared time-series database for OHLCV data and symbols
- **Redis** (optional): Caching layer for market data

### Data Flow Rules

**MARKET DATA (OHLCV, prices, symbols):**
- ✅ **Source**: TimescaleDB (via Redis cache)
- ✅ **Live data**: WebSocket or Kafka (when needed)
- ❌ **Never**: Direct Binance/Zerodha API calls for market data
- ❌ **Never**: CryptoTAEngine for market data

**USER ACCOUNT DATA (positions, balances, holdings):**
- ✅ **Source**: Direct Binance/Zerodha API calls
- Used only for user-specific portfolio data, not market prices

See `ARCHITECTURE.md` for detailed data flow diagrams and caching strategies.

### Backend Structure

- **Django Project**: `CryptoWebServer/` - Contains settings, URLs, WSGI configuration
- **Main App**: `home/` - Contains Django views, models, serializers, and URL routing
  - `views.py`: DRF API endpoints only (no template views)
  - `models.py`: `BacktestJob` model for tracking backtest job metadata
  - `serializers.py`: DRF serializers for API responses
  - `urls.py`: URL routing for REST API endpoints only
- **Broker Logic**: `app/` - Contains broker integrations
  - `broker_interface.py`: Abstract base class `BrokerInterface` defining the contract for broker integrations
  - `binance_api.py`: `BinanceBroker` class implementing Binance API via python-binance
  - `zerodha_api.py`: `ZerodhaBroker` class implementing Zerodha Kite Connect API

### Frontend Structure

- **React App**: `frontend/` - Single-page application built with React 17 and Material-UI
  - `src/components/App.js`: Main router component with navigation
  - `src/components/BinancePositions.js`: Display Binance crypto positions
  - `src/components/ZerodhaPositions.js`: Display Zerodha positions and holdings
  - `src/components/BrokerPortfolio.js`: Unified multi-broker portfolio view
  - `src/components/HistoricalData.js`: Query and display OHLCV historical data from TimescaleDB
  - `src/components/BacktestDashboard.js`: Backtest submission and results UI
  - `src/components/BacktestForm.js`: Form for submitting backtest jobs
  - `src/components/BacktestHistory.js`: List of past backtest jobs
  - `src/components/BacktestResults.js`: Detailed backtest results visualization
  - `src/components/BacktestComparison.js`: Compare multiple backtest runs
  - `src/components/MarketDataAdmin.js`: Admin UI for market data microservice
  - Build system: Webpack + Babel, outputs to `frontend/static/frontend/`
  - Frontend served via Django template at `frontend/templates/frontend/index.html`

### Key Design Patterns

1. **Broker Interface Pattern**: All broker implementations (`BinanceBroker`, `ZerodhaBroker`) implement the `BrokerInterface` ABC with methods: `get_positions()`, `get_account_info()`, `is_connected()`

2. **Microservice Proxy Pattern**: Backtesting requests are proxied to CryptoTAEngine via HTTP. Local `BacktestJob` model stores job metadata while full results remain in TA Engine's database.

3. **Shared Database**: Symbol management and OHLCV data stored in external TimescaleDB, accessed by multiple microservices.

4. **React Router**: Client-side routing with catch-all Django URL pattern to support React Router's browser history mode (see `home/urls.py:27`).

## Development Commands

### Backend (Django)

```bash
# Install Python dependencies (includes psycopg2 for PostgreSQL)
pip3 install -r requirements.txt

# Ensure TimescaleDB is running and configured (see TIMESCALE_SETUP.md)
# Update .env with correct TIMESCALE_* credentials

# Apply database migrations to TimescaleDB
python manage.py migrate

# Create superuser for admin
python manage.py createsuperuser

# Run Django development server
python manage.py runserver

# Django shell
python manage.py shell

# Create new migrations (if models change)
python manage.py makemigrations
```

### Frontend (React)

```bash
# Install Node.js dependencies
cd frontend
npm install

# Development build with watch mode
npm run dev

# Production build
npm run build
```

## Environment Configuration

Required environment variables in `.env`:

```bash
# Django
APP_NAME=CryptoAlgo
ALLOWED_HOSTS=localhost

# Binance API
BINANCE_API_KEY=your_binance_api_key
BINANCE_API_SECRET=your_binance_api_secret

# Zerodha API
ZERODHA_API_KEY=your_zerodha_api_key
ZERODHA_API_SECRET=your_zerodha_api_secret
ZERODHA_ACCESS_TOKEN=your_access_token

# CryptoTAEngine (Microservice)
TA_ENGINE_HOST=http://127.0.0.1
TA_ENGINE_PORT=8001

# TimescaleDB (PostgreSQL) - Django's primary database
# Also shared with CryptoMarketData microservice for market data
TIMESCALE_HOST=localhost
TIMESCALE_PORT=5432
TIMESCALE_DB=market_data_dev1
TIMESCALE_USER=postgres
TIMESCALE_PASSWORD=postgres
```

**Important:** Django now uses TimescaleDB as its primary database instead of SQLite. Make sure TimescaleDB is running and the credentials are correct. See `TIMESCALE_SETUP.md` for setup instructions.

The `.env` file is loaded via `python-dotenv` in `CryptoWebServer/settings.py:29-31`.

## API Endpoints

### Broker Positions

- `GET /api/binance/positions` - Get Binance account balances
- `GET /api/zerodha/positions` - Get Zerodha open positions (intraday/F&O)
- `GET /api/zerodha/holdings` - Get Zerodha holdings (long-term equity)
- `GET /api/zerodha/account` - Get Zerodha account info

### Historical Data

- `GET /api/historical/data` - Get OHLCV historical data from TimescaleDB
  - Query parameters:
    - `exchange` (optional, default: binance) - Exchange name (binance or zerodha)
    - `symbol` (required) - Trading pair symbol (e.g., BTCUSDT for Binance, SBIN for Zerodha)
    - `timeframe` (optional, default: 1h) - Candlestick timeframe (1m, 5m, 15m, 30m, 1h, 4h, 1d)
    - `limit` (optional, default: 100, max: 5000) - Number of candles to return
    - `start_date` (optional) - Start timestamp (ISO format)
    - `end_date` (optional) - End timestamp (ISO format)
  - Returns: OHLCV data with statistics (count, price range, change %)
  - **Note**: Data is queried from `<exchange>_<symbol>_kline_1m` tables and aggregated on-demand
  - **Symbol Sources**:
    - Binance symbols from `binance_symbols` table
    - Zerodha symbols from `symbols` table (where exchange='zerodha')

### Backtesting (Proxy to CryptoTAEngine)

- `GET /api/backtest/symbols` - Get available symbols from TimescaleDB
- `POST /api/backtest/submit` - Submit backtest job to TA Engine
- `GET /api/backtest/<job_id>/status` - Get backtest job status
- `GET /api/backtest/<job_id>/results` - Get full backtest results
- `GET /api/backtest/history` - Get list of all backtest jobs (supports filtering by status, symbol, strategy)
- `DELETE /api/backtest/<job_id>/delete` - Delete backtest job record

All API endpoints return JSON in format: `{"success": true/false, "data": {...}, "error": "..."}`

## Database Schema

### TimescaleDB (PostgreSQL) - Unified Database

All data is now stored in TimescaleDB, including both Django models and market data:

**Django Tables:**
- **auth_user**: User authentication (Django built-in)
- **django_session**: User sessions
- **BacktestJob**: Tracks metadata for backtests submitted to CryptoTAEngine
  - Primary key: `job_id` (UUID from TA Engine)
  - Parameters: strategy, symbol, exchange, timeframe, date range, initial_capital
  - Cached metrics: total_return, sharpe_ratio, max_drawdown, total_trades, win_rate
  - Status tracking: submitted → running → completed/failed
  - Indexed by: user, status, symbol, created_at

**Market Data Tables (shared with CryptoMarketData microservice):**
- **binance_symbols**: Binance trading pairs with metadata (symbol, base_asset, quote_asset, status)
- **symbols**: Zerodha trading symbols with metadata (exchange, symbol, base_asset, quote_asset, active, priority)
- **<exchange>_<symbol>_kline_1m**: Individual tables for each symbol's 1-minute OHLCV data
  - Example: `binance_BTCUSDT_kline_1m`, `zerodha_SBIN_kline_1m`
  - Columns: open_time, open, high, low, close, volume
  - All historical data stored as 1-minute candles
  - Aggregated to other timeframes (5m, 15m, 1h, etc.) on-demand by the API

## Important Notes

### Adding New Brokers

1. Create new file in `app/` (e.g., `interactive_brokers_api.py`)
2. Implement `BrokerInterface` class with required methods
3. Add serializer in `home/serializers.py`
4. Add API view in `home/views.py`
5. Add URL route in `home/urls.py`
6. Create React component in `frontend/src/components/`
7. Add route in `frontend/src/components/App.js`

### Backtesting Workflow

1. Frontend submits backtest via `POST /api/backtest/submit`
2. Django creates local `BacktestJob` record and proxies request to CryptoTAEngine
3. TA Engine processes backtest asynchronously, fetching data from TimescaleDB
4. Frontend polls `GET /api/backtest/<job_id>/status` for progress
5. When complete, fetch full results via `GET /api/backtest/<job_id>/results`
6. Results include metrics, equity curve, trades list, and performance charts

### React-Only Frontend

This project is a **pure React frontend** with no Django templates. All UI is rendered by React, and Django serves only as an API backend.

- All HTML rendering happens client-side via React
- Django `home/` app provides REST API endpoints only (no template views)
- The React app is served by the `frontend/` app via `frontend/templates/frontend/index.html`
- React Router handles all client-side routing with catch-all Django URL pattern in `frontend/urls.py`
- API endpoints are prefixed with `/api/` and served by `home/urls.py`

### Zerodha Authentication

Zerodha requires OAuth-style authentication flow. The `ZERODHA_ACCESS_TOKEN` must be manually refreshed daily via their login flow. Unlike Binance, it cannot be automated.

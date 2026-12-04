from django.urls import path
from home import views
from home import auth_views

# API endpoints only - React frontend handles all UI
# Note: These are included under 'api/' prefix in main urls.py
urlpatterns = [
    path('auth/login', auth_views.LoginAPIView.as_view(), name='api-auth-login'),
    path('auth/refresh', auth_views.RefreshAPIView.as_view(), name='api-auth-refresh'),
    # Health Dashboard
    path('health', views.HealthDashboardAPIView.as_view(), name='api-health-dashboard'),
    # Binance endpoints
    path('binance/positions', views.BinancePositionsAPIView.as_view(), name='api-binance-positions'),
    # Zerodha endpoints
    path('zerodha/positions', views.ZerodhaPositionsAPIView.as_view(), name='api-zerodha-positions'),
    path('zerodha/holdings', views.ZerodhaHoldingsAPIView.as_view(), name='api-zerodha-holdings'),
    path('zerodha/account', views.ZerodhaAccountAPIView.as_view(), name='api-zerodha-account'),
    # Backtesting endpoints
    path('backtest/symbols', views.SymbolsAPIView.as_view(), name='api-backtest-symbols'),
    path('backtest/strategies', views.BacktestStrategiesAPIView.as_view(), name='api-backtest-strategies'),
    path('backtest/coverage', views.BacktestCoverageAPIView.as_view(), name='api-backtest-coverage'),
    path('backtest/submit', views.BacktestSubmitAPIView.as_view(), name='api-backtest-submit'),
    path('backtest/<str:job_id>/status', views.BacktestStatusAPIView.as_view(), name='api-backtest-status'),
    path('backtest/<str:job_id>/results', views.BacktestResultsAPIView.as_view(), name='api-backtest-results'),
    path('backtest/history', views.BacktestHistoryAPIView.as_view(), name='api-backtest-history'),
    path('backtest/<str:job_id>/delete', views.BacktestDeleteAPIView.as_view(), name='api-backtest-delete'),
    # Historical data endpoint
    path('historical/data', views.HistoricalDataAPIView.as_view(), name='api-historical-data'),
    # Pivot trendlines endpoint
    path('historical/trendlines', views.PivotTrendlineAPIView.as_view(), name='api-historical-trendlines'),
    # Debug endpoint
    path('debug/ta-engine', views.TAEngineDebugAPIView.as_view(), name='api-debug-ta-engine'),
    # OMS / Decision Engine
    path('oms/orders', views.OmsOrdersAPIView.as_view(), name='api-oms-orders'),
    path('oms/positions', views.OmsPositionsAPIView.as_view(), name='api-oms-positions'),
    path('oms/fills', views.OmsFillsAPIView.as_view(), name='api-oms-fills'),
    path('oms/kill', views.OmsKillAPIView.as_view(), name='api-oms-kill'),
    path('oms/risk', views.OmsRiskAPIView.as_view(), name='api-oms-risk'),
    path('signals/intents', views.SignalsIntentsAPIView.as_view(), name='api-signals-intents'),
    path('zerodha/token/status', views.ZerodhaTokenStatusAPIView.as_view(), name='api-zerodha-token-status'),
    path('marketdata/<path:subpath>', views.MarketDataProxyAPIView.as_view(), name='api-marketdata-proxy'),
]

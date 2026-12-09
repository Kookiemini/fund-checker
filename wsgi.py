"""Запуск сайта на сервере (например, Render): gunicorn wsgi:app

Делает то же, что `python app.py`: включает память загрузок на 1 час и в фоне
заранее скачивает цены. Расчёты, правило и данные не меняются.

Yahoo Finance блокирует облачные серверы (ошибка 429), и запросы к нему зависают.
Поэтому на сервере цены фондов сразу берутся из сохранённых файлов data/raw
(сайт честно пишет об этом в панели честности). Ставка и инфляция FRED скачиваются как обычно.
Чтобы всё же пробовать Yahoo, задайте переменную окружения YAHOO_ON=1.
"""
import os
import threading

import data
import app as site

if os.getenv("YAHOO_ON") != "1":
    def _saved_prices_only(ticker):
        raise data.ApiError("Yahoo Finance blocks requests from this server.")
    data._download_prices = _saved_prices_only

site.enable_download_cache()
threading.Thread(target=site.warm_up, daemon=True).start()

app = site.app

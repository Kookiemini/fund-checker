"""Запуск сайта на сервере (например, Render): gunicorn wsgi:app

Делает то же, что `python app.py`: включает память загрузок на 1 час и в фоне
заранее скачивает цены. Расчёты, правило и данные не меняются.
"""
import threading

import app as site

site.enable_download_cache()
threading.Thread(target=site.warm_up, daemon=True).start()

app = site.app

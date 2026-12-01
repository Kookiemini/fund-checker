#!/bin/bash
# Fund Finder: запуск сайта одним двойным щелчком
cd "$(dirname "$0")"
if [ ! -d .venv ]; then
  echo "First start: installing Python packages (about a minute)..."
  python3 -m venv .venv && ./.venv/bin/pip install -r requirements.txt
fi
source .venv/bin/activate
lsof -ti:5000 | xargs kill 2>/dev/null
(sleep 4; open http://127.0.0.1:5000) &
python app.py

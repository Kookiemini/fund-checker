"""Тесты страницы Forecast (forecast.py и /forecast). Интернет НЕ нужен: данные synthetic."""
import json

import numpy as np
import pandas as pd
import pytest

import app as appmod
import data
import extras
import forecast

MONTHS = pd.date_range("2005-01-31", periods=240, freq="ME")


def test_constant_returns_give_one_known_answer():
    # synthetic: каждый месяц ровно +1% -> любой "перемешанный" путь одинаковый: 1.01^36 через 3 года
    returns = pd.Series(0.01, index=MONTHS)
    rows = forecast.summarize(forecast.simulate(returns, 120, paths=200), 1000)
    three = rows[0]
    assert three["years"] == 3
    for value in three["values"].values():
        assert value == pytest.approx(1000 * 1.01 ** 36)
    assert three["loss_chance"] == 0 and three["median_per_year"] == pytest.approx(1.01 ** 12 - 1)


def test_scenarios_are_ordered_repeatable_and_widen_with_time():
    returns = pd.Series(np.random.default_rng(3).normal(0.006, 0.045, len(MONTHS)), index=MONTHS)
    growth = forecast.simulate(returns, 120, paths=2000)
    assert np.array_equal(growth, forecast.simulate(returns, 120, paths=2000))   # тот же seed - те же числа
    rows = forecast.summarize(growth, 1000)
    for r in rows:
        v = [r["values"][p] for p in forecast.PERCENTILES]
        assert v == sorted(v)                                                    # плохой <= средний <= хороший
    spreads = [r["values"][95] - r["values"][5] for r in rows]
    assert spreads == sorted(spreads)                                            # 10 лет шире, чем 3 года
    assert rows[-1]["loss_chance"] <= rows[0]["loss_chance"]                     # дольше держим - реже минус


def test_horizon_longer_than_history_still_works():
    returns = pd.Series(np.random.default_rng(4).normal(0.005, 0.04, 60), index=MONTHS[:60])
    assert forecast.simulate(returns, 120, paths=100).shape == (100, 120)


@pytest.fixture
def site(tmp_path, monkeypatch):
    idx = pd.bdate_range("2000-01-03", "2026-11-13")
    r = np.random.default_rng(1).normal(0.0004, 0.012, len(idx))
    monkeypatch.setattr(data, "RAW_DIR", tmp_path / "raw")
    monkeypatch.setattr(data, "_download_prices", lambda t: pd.DataFrame({t: 100 * np.cumprod(1 + r)}, index=idx))
    monkeypatch.setattr(data, "_download_risk_free", lambda: pd.DataFrame({data.RF_SERIES: 2.0}, index=idx))
    monkeypatch.setattr(forecast, "PATHS", 500)                                  # быстрее; в настоящем запуске 10 000
    return appmod.app.test_client()


def page(site, **q):
    query = {"goal": "20000", "amount": "1000", "add": "100", "years": "10", "start": "2023-01-02", "end": "2026-11-13"}
    query.update(q)
    return site.get("/", query_string=query).get_data(as_text=True)


def goal_data(html):
    return json.loads(html.split('id="goal-data">')[1].split("</script>")[0])


def test_one_page_has_all_sections_and_goal_data(site):
    html = page(site)
    assert 'class="error"' not in html
    for title in ["Your plan", "Best ways to reach", "Other funds that gave", "Mix funds",
                  "Rule Lab: would a simple rule have helped?", "How we calculate", "Deep analysis", "Honesty panel"]:
        assert title in html, title
    d = goal_data(html)
    kinds = {o["kind"] for o in d["options"]}
    assert kinds == {"fund", "mix", "rule"}
    chances = [o["chance"] for o in d["options"]]
    assert chances == sorted(chances, reverse=True)                              # от лучшего к худшему
    assert d["pct"] == pytest.approx(extras.required_pct(1000, 100, 20000, 10))
    assert f'{round(d["pct"], 2):g}% a year or more' in html                    # Other funds: нужный % в год
    assert 'href="/forecast"' not in html and 'href="/rule-lab"' not in html      # одна страница, без переходов


def test_monthly_top_up_raises_money_put_in(site):
    d = goal_data(page(site, add="100", years="3"))
    assert d["put_in"] == pytest.approx(1000 + 100 * 36)
    assert d["options"][0]["put_path"][-1] == pytest.approx(1000 + 100 * 36)


def test_old_target_links_still_work(site):
    html = site.get("/?target=8&amount=1000&add=0&start=2023-01-02&end=2026-11-13").get_data(as_text=True)
    assert 'class="error"' not in html
    d = goal_data(html)
    assert d["years"] == 10 and d["pct"] == pytest.approx(8, abs=0.01)         # цель = ровный рост на 8% за 10 лет


def test_api_goal_recalculates_and_checks_inputs(site):
    ok = site.get("/api/goal?goal=50000&amount=5000&add=50&years=7").get_json()
    assert ok["goal"] == 50000 and ok["years"] == 7 and ok["options"]
    assert all(0 <= o["chance"] <= 1 for o in ok["options"])
    for bad, text in [("goal=abc&amount=1000&years=5", "amount you want to have"),
                      ("goal=5000&amount=-1&years=5", "amount you invest now"),
                      ("goal=5000&amount=1000&add=-5&years=5", "monthly top-up"),
                      ("goal=5000&amount=1000&years=0", "number of years"),
                      ("goal=5000&amount=1000&years=41", "number of years"),
                      ("goal=5000&amount=0&add=0&years=5", "at least one must be more than 0")]:
        r = site.get(f"/api/goal?{bad}")
        assert r.status_code == 400 and text in r.get_json()["error"], bad


def test_api_forecast_recalculates_and_checks_inputs(site):
    ok = site.get("/api/forecast?target=10&amount=5000&add=50&assets=SPY,RULE_MA10").get_json()
    assert [i["asset"] for i in ok["items"]] == ["SPY", "RULE_MA10"] and ok["amount"] == 5000
    assert 0 <= ok["items"][0]["rows"][2]["chance_target"] <= 1
    for bad in ["amount=abc", "amount=0", "amount=1e12", "amount=1000&add=-5"]:
        r = site.get(f"/api/forecast?target=10&assets=SPY&{bad}")
        assert r.status_code == 400 and "Enter the" in r.get_json()["error"], bad
    assert site.get("/api/forecast?target=10&amount=1000&assets=BITO").status_code == 400


def test_bad_amount_on_the_page_gives_clear_error(site):
    assert "Enter the amount you invest now as a number from 0 to" in page(site, amount="abc")


def test_high_target_shows_warning(site):
    assert "a very high target" in page(site, goal="200000", add="0", years="5")
    assert "No steady growth below 1000% a year" in page(site, goal="900000000", add="0", years="1")
    assert "a very high target" not in page(site, goal="2000", add="0", years="5")


def test_fund_row_opens_full_check_without_leaving_the_page(site):
    html = site.get("/api/fund?fund=QQQ&benchmark=SPY&start=2023-01-02&end=2026-11-13&target=8").get_data(as_text=True)
    assert "data-fund-chart" in html and "Compare with" in html and "advert" not in html.lower()
    assert "Please choose a fund from the list." in site.get("/api/fund?fund=BITO&start=2023-01-02&end=2026-11-13").get_data(as_text=True)


def test_own_percent_in_other_funds_check(site):
    plan = page(site)
    assert 'id="chk-pct"' in plan and "This is the % your plan needs" in plan
    own = page(site, target="5", check="1")
    assert "Other funds that gave 5% a year or more" in own and "You typed your own number" in own
    assert '<details class="sec" id="funds-sec" open>' in own
    assert '<input type="hidden" name="target" value="5">' in own          # новая цель не сбрасывает своё число
    assert goal_data(own)["pct"] == goal_data(plan)["pct"]                 # план и варианты от этого не меняются
    bad = page(site, target="abc", check="1")
    assert "Enter a number from 0 to 1000" in bad and "Best ways to reach" in bad

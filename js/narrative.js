"use strict";

(function () {
  var EUROSTAT_URL = "https://raw.githubusercontent.com/EdenRochmanSharabi/renfe-tracker/data/static/eurostat_es.json";
  var SERIES_URL = "data/narrative.json";
  var DEATHS_FROM = 2015;
  var DEATHS_TO = 2024;
  var PUNCTUALITY_AXIS = { min: 60, max: 100 };
  var NETWORK_AXIS = { min: 10000 };
  var CRIT = "#ef4444";
  var WARN = "#f59e0b";
  var GOOD = "#10b981";
  var ACCENT = "#38bdf8";
  var MUTED = "#4a5568";
  var TEXT2 = "#7b8ba8";
  var GRID = "rgba(56, 189, 248, 0.06)";

  var baseOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { color: TEXT2, font: { size: 10, family: "system-ui" }, boxWidth: 12 },
      },
    },
    scales: {
      x: {
        ticks: { color: MUTED, font: { size: 9 } },
        grid: { color: GRID },
      },
      y: {
        ticks: { color: MUTED, font: { size: 9 } },
        grid: { color: GRID },
      },
    },
  };

  function merge(base, overrides) {
    var result = JSON.parse(JSON.stringify(base));
    for (var key in overrides) {
      if (typeof overrides[key] === "object" && !Array.isArray(overrides[key]) && result[key]) {
        result[key] = merge(result[key], overrides[key]);
      } else {
        result[key] = overrides[key];
      }
    }
    return result;
  }

  function init() {
    var series = RENFE.fetchJSON(SERIES_URL);
    drawSeries(series, "punctuality", drawPunctuality);
    drawSeries(series, "investment", drawInvestment);
    drawSeries(series, "network", drawNetwork);
    drawSeries(series, "passengers", drawPassengers);

    var deathsCanvas = document.getElementById("chart-accidents");
    RENFE.fetchJSON(EUROSTAT_URL)
      .then(function (json) { drawDeaths(deathsCanvas, yearlyDeaths(json.rows)); })
      .catch(function (err) {
        console.warn("Datos de Eurostat no disponibles:", err.message);
        deathsCanvas.parentNode.textContent = "No se han podido cargar los datos de Eurostat.";
      });
  }

  function drawSeries(loading, key, draw) {
    var canvas = document.getElementById("chart-" + key);
    loading
      .then(function (json) { draw(canvas, json[key].series); })
      .catch(function (err) {
        console.warn("Serie no disponible:", key, err.message);
        canvas.parentNode.textContent = "No se han podido cargar los datos de este gráfico.";
      });
  }

  function publishedValues(series, name) {
    var found = series.find(function (s) { return s.name === name; });
    if (!found) throw new Error("falta la serie " + name);
    return new Map(found.data
      .filter(function (point) { return point.value !== null; })
      .map(function (point) { return [point.year, point.value]; }));
  }

  /** Datasets over every year from the first to the last published; a year without value is null. */
  function yearlyData(series, styles) {
    var names = Object.keys(styles);
    var values = names.map(function (name) { return publishedValues(series, name); });
    var published = values.flatMap(function (byYear) { return Array.from(byYear.keys()); });
    if (!published.length) throw new Error("sin valores publicados");
    var years = [];
    for (var year = Math.min.apply(null, published); year <= Math.max.apply(null, published); year++) years.push(year);
    console.debug(new Date().toLocaleTimeString("en-GB") + " [devlog] narrative.yearlyData.aligned series=" + names.length + " years=" + years.length + " published=" + published.length);
    return {
      labels: years.map(String),
      datasets: names.map(function (name, i) {
        var data = years.map(function (y) { return values[i].has(y) ? values[i].get(y) : null; });
        return Object.assign({ data: data }, styles[name]);
      }),
    };
  }

  function drawPunctuality(canvas, series) {
    new Chart(canvas, {
      type: "line",
      data: yearlyData(series, {
        "Renfe AVE y Larga Distancia, menos de 5 minutos": {
          label: "AVE y Larga Distancia, menos de 5 min",
          borderColor: CRIT,
          backgroundColor: "rgba(239, 68, 68, 0.1)",
          fill: true,
          tension: 0.3,
          pointRadius: 3,
          pointBackgroundColor: CRIT,
        },
      }),
      options: merge(baseOpts, {
        scales: {
          y: merge(PUNCTUALITY_AXIS, { ticks: { callback: function (v) { return v + "%"; } } }),
        },
      }),
    });
  }

  function drawInvestment(canvas, series) {
    new Chart(canvas, {
      type: "bar",
      data: yearlyData(series, {
        "Espana": {
          label: "España (€/km de línea)",
          backgroundColor: "rgba(239, 68, 68, 0.7)",
          borderColor: CRIT,
          borderWidth: 1,
        },
        "Media UE-27": {
          label: "Media UE-27 (€/km de línea)",
          backgroundColor: "rgba(56, 189, 248, 0.3)",
          borderColor: ACCENT,
          borderWidth: 1,
        },
      }),
      options: merge(baseOpts, {
        scales: {
          y: { ticks: { callback: function (v) { return (v / 1000).toFixed(0) + "k€"; } } },
        },
      }),
    });
  }

  function drawNetwork(canvas, series) {
    new Chart(canvas, {
      type: "line",
      data: yearlyData(series, {
        "Red de Renfe (ancho iberico y, desde 1992, AVE)": {
          label: "Red de Renfe (km)",
          borderColor: WARN,
          backgroundColor: WARN,
          pointRadius: 0,
        },
        "Red Adif (iberico, estandar, mixto y metrico)": {
          label: "Red de Adif, con la antigua FEVE (km)",
          borderColor: ACCENT,
          backgroundColor: ACCENT,
          pointRadius: 0,
        },
      }),
      options: merge(baseOpts, {
        scales: {
          y: merge(NETWORK_AXIS, { ticks: { callback: function (v) { return (v / 1000).toFixed(0) + "k"; } } }),
        },
      }),
    });
  }

  function drawPassengers(canvas, series) {
    new Chart(canvas, {
      type: "bar",
      data: yearlyData(series, {
        "Cercanias (Renfe, ancho iberico)": {
          label: "Cercanías",
          backgroundColor: "rgba(56, 189, 248, 0.6)",
          borderColor: ACCENT,
          borderWidth: 1,
        },
        "Cercanias (Renfe, ancho metrico)": {
          label: "Cercanías, ancho métrico",
          backgroundColor: "rgba(123, 139, 168, 0.6)",
          borderColor: TEXT2,
          borderWidth: 1,
        },
        "Media Distancia (convencional, Avant y ancho metrico)": {
          label: "Media Distancia",
          backgroundColor: "rgba(245, 158, 11, 0.6)",
          borderColor: WARN,
          borderWidth: 1,
        },
        "Larga Distancia y AVE (todos los operadores)": {
          label: "Larga Distancia y AVE",
          backgroundColor: "rgba(16, 185, 129, 0.6)",
          borderColor: GOOD,
          borderWidth: 1,
        },
      }),
      options: merge(baseOpts, {
        scales: {
          x: { stacked: true },
          y: { stacked: true, ticks: { callback: function (v) { return v + "M"; } } },
        },
      }),
    });
  }

  function yearlyDeaths(rows) {
    var deaths = rows.filter(function (r) {
      return r.dataset === "tran_sf_railvi" && r.accident === "TOTAL" &&
        r.victim === "KIL" && r.pers_cat === "TOTAL" &&
        r.year >= DEATHS_FROM && r.year <= DEATHS_TO;
    });
    console.debug(new Date().toLocaleTimeString("en-GB") + " [devlog] narrative.yearlyDeaths.filter rows=" + rows.length + " kept=" + deaths.length);
    if (!deaths.length) throw new Error("sin filas de muertes");
    return deaths.sort(function (a, b) { return a.year - b.year; });
  }

  function drawDeaths(canvas, deaths) {
    new Chart(canvas, {
      type: "bar",
      data: {
        labels: deaths.map(function (r) { return String(r.year); }),
        datasets: [{
          label: "Muertes",
          data: deaths.map(function (r) { return r.value; }),
          backgroundColor: function (ctx) {
            return ctx.raw >= 22 ? "rgba(239, 68, 68, 0.7)" : "rgba(239, 68, 68, 0.4)";
          },
          borderColor: CRIT,
          borderWidth: 1,
        }],
      },
      options: merge(baseOpts, {
        scales: {
          y: { beginAtZero: true },
        },
        plugins: { legend: { display: false } },
      }),
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

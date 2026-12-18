"use strict";

const get = (id) => document.getElementById(id);
const filters = get("filters");
const fields = {
  query: get("query"),
  service: get("service"),
  scope: get("scope"),
  sort: get("sort"),
  year: get("year"),
  genre: get("genre"),
  runtime: get("runtime"),
  rating: get("rating"),
};
const resultCount = get("result-count");
const heading = get("results-title");
const gallery = get("gallery");
const template = get("film-card");
const loadMore = get("load-more");
const reset = get("reset");
const batchSize = 30;
const collator = new Intl.Collator("en-GB", { sensitivity: "base", numeric: true });
const normalise = (title) => title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase();

let catalogue;
let activeResults = [];
let displayed = 0;

function filmCard(film) {
  const card = template.content.firstElementChild.cloneNode(true);
  card.querySelector("h3").textContent = film.title;
  card.querySelector(".poster-title").textContent = film.title;
  card.querySelector(".film-meta").textContent = [
    film.year,
    film.runtime && film.runtime + " min",
    film.special && "TV special",
  ].filter(Boolean).join(" · ");
  const image = card.querySelector("img");
  if (film.poster) {
    image.addEventListener("error", () => { image.hidden = true; }, { once: true });
    image.src = film.poster;
    image.hidden = false;
  }
  if (film.tmdbRating !== null) {
    const score = card.querySelector(".score");
    score.textContent = "TMDB " + film.tmdbRating.toFixed(1);
    score.hidden = false;
  }
  for (const service of film.services) {
    const badge = document.createElement("span");
    badge.className = "provider";
    badge.dataset.provider = service;
    badge.textContent = service;
    card.querySelector(".services").append(badge);
  }
  for (const [publisher, url] of Object.entries(film.links)) {
    const link = document.createElement("a");
    link.href = url;
    link.textContent = publisher;
    link.setAttribute("aria-label", film.title + " on " + publisher);
    card.querySelector(".title-links").append(link);
  }
  return card;
}

function appendResults() {
  const fragment = document.createDocumentFragment();
  const next = activeResults.slice(displayed, displayed + batchSize);
  for (const film of next) fragment.append(filmCard(film));
  gallery.append(fragment);
  displayed += next.length;
  loadMore.hidden = displayed >= activeResults.length;
  if (activeResults.length) {
    const total = new Intl.NumberFormat("en-GB").format(activeResults.length);
    const suffix = activeResults.length === 1 ? " film" : " films";
    const years = fields.scope.value === "recent"
      ? " · " + catalogue.recentFrom + "–" + catalogue.recentThrough
      : "";
    resultCount.textContent = total + suffix + years +
      (displayed < activeResults.length ? " · Showing " + displayed : "");
  } else {
    resultCount.textContent = "No films match these filters.";
  }
}

function inScope(film, scope) {
  if (scope === "all") return true;
  if (film.special) return false;
  return scope === "films" || (
    film.year >= catalogue.recentFrom && film.year <= catalogue.recentThrough
  );
}

function populateOptions(select, choices) {
  const selection = select.value;
  select.length = 1;
  for (const choice of choices) select.add(new Option(String(choice), String(choice)));
  if (choices.map(String).includes(selection)) select.value = selection;
}

function refreshSecondaryChoices() {
  const films = catalogue.films.filter((film) => inScope(film, fields.scope.value));
  const years = [...new Set(films.map((film) => film.year))].sort((a, b) => b - a);
  const genres = [...new Set(films.flatMap((film) => film.genres))].sort(collator.compare);
  populateOptions(fields.year, years);
  populateOptions(fields.genre, genres);
}

function applyFilters() {
  const query = normalise(fields.query.value.trim());
  const service = fields.service.value;
  const scope = fields.scope.value;
  const genre = fields.genre.value;
  const year = Number(fields.year.value);
  const maximumRuntime = Number(fields.runtime.value);
  const minimumRating = Number(fields.rating.value);
  const sort = fields.sort.value;
  const byTitle = (a, b) => collator.compare(a.title, b.title) || a.year - b.year;

  activeResults = catalogue.films.filter((film) => (
    inScope(film, scope) &&
    (!query || normalise(film.title).includes(query)) &&
    (!service || film.services.includes(service)) &&
    (!year || year === film.year) &&
    (!genre || film.genres.includes(genre)) &&
    (!maximumRuntime || (film.runtime !== null && film.runtime <= maximumRuntime)) &&
    (!minimumRating || (film.tmdbRating !== null && film.tmdbRating >= minimumRating))
  ));
  const order = {
    rating: (a, b) => (b.tmdbRating ?? -1) - (a.tmdbRating ?? -1) || byTitle(a, b),
    critics: (a, b) => (a.criticsOrder ?? Infinity) - (b.criticsOrder ?? Infinity) || byTitle(a, b),
    year: (a, b) => b.year - a.year || byTitle(a, b),
    title: byTitle,
    runtime: (a, b) => (a.runtime ?? Infinity) - (b.runtime ?? Infinity) || byTitle(a, b),
  };
  activeResults.sort(order[sort]);
  heading.textContent = {
    recent: "Recent films",
    films: "Films from all years",
    all: "Films and specials",
  }[scope];
  reset.hidden = ![query, service, genre, year, maximumRuntime, minimumRating].some(Boolean) &&
    scope === "recent" && sort === "critics";
  displayed = 0;
  gallery.replaceChildren();
  appendResults();
}

function addHeroPosters() {
  const target = get("hero-posters");
  for (const title of ["The Snow Sister", "That Christmas", "Red One"]) {
    const film = catalogue.films.find((item) => item.title === title);
    if (!film?.poster) continue;
    const image = document.createElement("img");
    image.alt = "";
    image.width = 342;
    image.height = 513;
    image.decoding = "async";
    image.addEventListener("error", () => image.remove(), { once: true });
    image.src = film.poster;
    target.append(image);
  }
}

async function start() {
  try {
    const response = await fetch("catalogue.json");
    if (!response.ok) throw new Error("Catalogue HTTP " + response.status);
    catalogue = await response.json();
    const checked = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
      .format(new Date(catalogue.availabilityChecked + "T00:00:00Z"));
    get("snapshot").textContent = "Availability checked " + checked;
    addHeroPosters();
    refreshSecondaryChoices();
    get("filter-choices").disabled = false;
    applyFilters();
    fields.query.addEventListener("input", applyFilters);
    filters.addEventListener("change", (event) => {
      if (event.target === fields.query) return;
      if (event.target === fields.scope) refreshSecondaryChoices();
      applyFilters();
    });
    filters.addEventListener("submit", (event) => event.preventDefault());
    loadMore.addEventListener("click", appendResults);
    reset.addEventListener("click", () => {
      filters.reset();
      refreshSecondaryChoices();
      applyFilters();
      fields.query.focus();
    });
  } catch (error) {
    resultCount.textContent = "The catalogue could not load. Refresh the page to try again.";
    console.error(error);
  }
}

start();

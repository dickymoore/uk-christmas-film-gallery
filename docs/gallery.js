"use strict";

const get = (id) => document.getElementById(id);
const filters = get("filters");
const fields = {
  query: get("query"),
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
const serviceChoices = get("service-choices");
const showHidden = get("show-hidden");
const preferencesKey = "uk-christmas-gallery.preferences.v1";
const batchSize = 30;
const collator = new Intl.Collator("en-GB", { sensitivity: "base", numeric: true });
const normalise = (title) => title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase();

let catalogue;
let activeResults = [];
let displayed = 0;
let showingHidden = false;
const preferences = readPreferences();
const hiddenFilms = new Set(preferences.hiddenFilms);
const excludedServices = new Set(preferences.excludedServices);

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    return {
      hiddenFilms: Array.isArray(saved?.hiddenFilms) ? saved.hiddenFilms : [],
      excludedServices: Array.isArray(saved?.excludedServices) ? saved.excludedServices : [],
    };
  } catch {
    return { hiddenFilms: [], excludedServices: [] };
  }
}

function savePreferences() {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({
      hiddenFilms: [...hiddenFilms],
      excludedServices: [...excludedServices],
    }));
  } catch {
    // The controls still work in the current tab if storage is blocked.
  }
}

function filmKey(film) {
  return film.links.TMDB || film.links.IMDb || film.links["Rotten Tomatoes"] ||
    JSON.stringify([film.title, film.year]);
}

function populateServices() {
  for (const service of catalogue.services) {
    const label = document.createElement("label");
    label.className = "service-choice";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = service;
    box.checked = !excludedServices.has(service);
    label.append(box, service);
    serviceChoices.append(label);
  }
}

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
  const visibility = card.querySelector(".film-visibility");
  const name = showingHidden ? "Unhide" : "Hide";
  visibility.textContent = name;
  visibility.setAttribute("aria-label", name + " " + film.title + " (" + film.year + ")");
  visibility.addEventListener("click", () => {
    const index = Array.from(gallery.children).indexOf(card);
    const visibleCount = displayed;
    if (showingHidden) hiddenFilms.delete(filmKey(film));
    else hiddenFilms.add(filmKey(film));
    if (!hiddenFilms.size) showingHidden = false;
    savePreferences();
    applyFilters(visibleCount);
    const buttons = gallery.querySelectorAll(".film-visibility");
    (buttons[Math.min(index, buttons.length - 1)] || fields.query).focus();
  });
  return card;
}

function appendResults(limit = batchSize) {
  const fragment = document.createDocumentFragment();
  const next = activeResults.slice(displayed, displayed + limit);
  for (const film of next) fragment.append(filmCard(film));
  gallery.append(fragment);
  displayed += next.length;
  loadMore.hidden = displayed >= activeResults.length;
  if (activeResults.length) {
    const total = new Intl.NumberFormat("en-GB").format(activeResults.length);
    const suffix = activeResults.length === 1 ? " film" : " films";
    const years = !showingHidden && fields.scope.value === "recent"
      ? " · " + catalogue.recentFrom + "–" + catalogue.recentThrough
      : "";
    resultCount.textContent = total + suffix + years +
      (displayed < activeResults.length ? " · Showing " + displayed : "");
  } else {
    resultCount.textContent = !showingHidden && catalogue.services.every(service => excludedServices.has(service))
      ? "Tick a streaming service to see its films."
      : "No films match these filters.";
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

function applyFilters(limit = batchSize) {
  const query = normalise(fields.query.value.trim());
  const scope = fields.scope.value;
  const genre = fields.genre.value;
  const year = Number(fields.year.value);
  const maximumRuntime = Number(fields.runtime.value);
  const minimumRating = Number(fields.rating.value);
  const sort = fields.sort.value;
  const byTitle = (a, b) => collator.compare(a.title, b.title) || a.year - b.year;

  activeResults = catalogue.films.filter((film) => showingHidden
    ? hiddenFilms.has(filmKey(film)) && (!query || normalise(film.title).includes(query))
    : !hiddenFilms.has(filmKey(film)) &&
    inScope(film, scope) &&
    (!query || normalise(film.title).includes(query)) &&
    film.services.some(service => !excludedServices.has(service)) &&
    (!year || year === film.year) &&
    (!genre || film.genres.includes(genre)) &&
    (!maximumRuntime || (film.runtime !== null && film.runtime <= maximumRuntime)) &&
    (!minimumRating || (film.tmdbRating !== null && film.tmdbRating >= minimumRating))
  );
  const order = {
    rating: (a, b) => (b.tmdbRating ?? -1) - (a.tmdbRating ?? -1) || byTitle(a, b),
    critics: (a, b) => (a.criticsOrder ?? Infinity) - (b.criticsOrder ?? Infinity) || byTitle(a, b),
    year: (a, b) => b.year - a.year || byTitle(a, b),
    title: byTitle,
    runtime: (a, b) => (a.runtime ?? Infinity) - (b.runtime ?? Infinity) || byTitle(a, b),
  };
  activeResults.sort(order[sort]);
  heading.textContent = showingHidden ? "Hidden films" : {
    recent: "Recent films",
    films: "Films from all years",
    all: "Films and specials",
  }[scope];
  reset.hidden = showingHidden || (![
    query, genre, year, maximumRuntime, minimumRating,
  ].some(Boolean) && scope === "recent" && sort === "critics");
  showHidden.hidden = hiddenFilms.size === 0;
  showHidden.textContent = showingHidden ? "Back to films" : "View hidden (" + hiddenFilms.size + ")";
  showHidden.setAttribute("aria-pressed", String(showingHidden));
  displayed = 0;
  gallery.replaceChildren();
  appendResults(limit);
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
    get("snapshot").textContent = "Catalogue updated " + checked;
    addHeroPosters();
    populateServices();
    refreshSecondaryChoices();
    get("filter-choices").disabled = false;
    applyFilters();
    fields.query.addEventListener("input", () => applyFilters());
    filters.addEventListener("change", (event) => {
      if (event.target === fields.query) return;
      if (event.target === fields.scope) refreshSecondaryChoices();
      if (serviceChoices.contains(event.target)) {
        if (event.target.checked) excludedServices.delete(event.target.value);
        else excludedServices.add(event.target.value);
        savePreferences();
      }
      showingHidden = false;
      applyFilters();
    });
    filters.addEventListener("submit", (event) => event.preventDefault());
    loadMore.addEventListener("click", () => appendResults());
    showHidden.addEventListener("click", () => {
      showingHidden = !showingHidden;
      applyFilters();
    });
    reset.addEventListener("click", () => {
      filters.reset();
      for (const box of serviceChoices.querySelectorAll("input")) {
        box.checked = !excludedServices.has(box.value);
      }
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

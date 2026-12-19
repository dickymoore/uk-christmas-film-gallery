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
  tomatometer: get("tomatometer"),
};
const resultCount = get("result-count");
const heading = get("results-title");
const gallery = get("gallery");
const template = get("film-card");
const loadMore = get("load-more");
const reset = get("reset");
const serviceChoices = get("service-choices");
const certificateChoices = get("certificate-choices");
const showHidden = get("show-hidden");
const preferencesKey = "uk-christmas-gallery.preferences.v2";
const certificateOrder = [
  "ALL", "U", "PG", ...Array.from({length: 19}, (_, age) => {
    const label = age + "+";
    return age === 12 ? ["12", "12A", label] : age === 15 || age === 18 ? [String(age), label] : label;
  }).flat(), "R18", "Not listed",
];
function ageRatings(film) {
  const ratings = (film.streamingAgeRatings || []).map(item => item.rating);
  const certificate = film.bbfcRating || film.ukCertificate;
  if (certificate) ratings.push(certificate);
  return ratings.length ? ratings : ["Not listed"];
}
const batchSize = 30;
const collator = new Intl.Collator("en-GB", { sensitivity: "base", numeric: true });
const normalise = (title) => title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase();

let catalogue;
let personalScores;
let activeResults = [];
let displayed = 0;
let showingHidden = false;
const preferences = readPreferences();
const hiddenFilms = new Set(preferences.hiddenFilms);
const selectedServices = new Set(preferences.selectedServices);
const selectedCertificates = new Set(preferences.selectedCertificates);
const checkboxGroups = new Map([
  [serviceChoices, selectedServices],
  [certificateChoices, selectedCertificates],
]);

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey));
    const previous = saved ?? JSON.parse(localStorage.getItem("uk-christmas-gallery.preferences.v1"));
    return {
      hiddenFilms: Array.isArray(previous?.hiddenFilms) ? previous.hiddenFilms : [],
      selectedServices: Array.isArray(saved?.selectedServices) ? saved.selectedServices : [],
      selectedCertificates: Array.isArray(saved?.selectedCertificates) ? saved.selectedCertificates : [],
    };
  } catch {
    return { hiddenFilms: [], selectedServices: [], selectedCertificates: [] };
  }
}

function savePreferences() {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({
      hiddenFilms: [...hiddenFilms],
      selectedServices: [...selectedServices],
      selectedCertificates: [...selectedCertificates],
    }));
  } catch {
    // The controls still work in the current tab if storage is blocked.
  }
}

function filmKey(film) {
  return film.links.TMDB || film.links.IMDb || film.links["Rotten Tomatoes"] ||
    JSON.stringify([film.title, film.year]);
}

function populateCheckboxes(container, choices, selected) {
  for (const choice of choices) {
    const label = document.createElement("label");
    label.className = "service-choice";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = choice;
    box.checked = selected.has(choice);
    label.append(box, choice);
    container.append(label);
  }
}

function filmCard(film) {
  const card = template.content.firstElementChild.cloneNode(true);
  card.querySelector("h3").textContent = film.title;
  card.querySelector(".poster-title").textContent = film.title;
  card.querySelector(".film-meta").textContent = [
    film.year,
    film.runtime && film.runtime + " min",
    !film.bbfcRating && film.ukCertificate && "UK " + film.ukCertificate,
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
    const critics = publisher === "Rotten Tomatoes" ? personalScores?.[url] : undefined;
    link.textContent = publisher;
    if (publisher === "BBFC") link.textContent = "BBFC " + film.bbfcRating;
    if (critics !== undefined) link.textContent += " · " + critics + "%";
    link.setAttribute("aria-label", film.title + " on " + link.textContent);
    card.querySelector(".title-links").append(link);
  }
  for (const {source, rating, url} of film.streamingAgeRatings || []) {
    const link = document.createElement("a");
    link.href = url;
    link.textContent = source + " " + rating;
    link.setAttribute("aria-label", film.title + " age rating on " + source + " " + rating);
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

function applyFilters(limit = batchSize) {
  const query = normalise(fields.query.value.trim());
  const scope = fields.scope.value;
  const genre = fields.genre.value;
  const year = Number(fields.year.value);
  const maximumRuntime = Number(fields.runtime.value);
  const minimumRating = Number(fields.rating.value);
  const minimumCritics = personalScores && fields.tomatometer.validity.valid
    ? fields.tomatometer.valueAsNumber : NaN;
  const sort = fields.sort.value;
  const byTitle = (a, b) => collator.compare(a.title, b.title) || a.year - b.year;

  activeResults = catalogue.films.filter((film) => showingHidden
    ? hiddenFilms.has(filmKey(film)) && (!query || normalise(film.title).includes(query))
    : !hiddenFilms.has(filmKey(film)) &&
    inScope(film, scope) &&
    (!query || normalise(film.title).includes(query)) &&
    (!selectedServices.size || film.services.some(service => selectedServices.has(service))) &&
    (!selectedCertificates.size || ageRatings(film).some(value => selectedCertificates.has(value))) &&
    (!year || year === film.year) &&
    (!genre || film.genres.includes(genre)) &&
    (!maximumRuntime || (film.runtime !== null && film.runtime <= maximumRuntime)) &&
    (!minimumRating || (film.tmdbRating !== null && film.tmdbRating >= minimumRating)) &&
    (Number.isNaN(minimumCritics) || personalScores[film.links["Rotten Tomatoes"]] >= minimumCritics)
  );
  const order = {
    rating: (a, b) => (b.tmdbRating ?? -1) - (a.tmdbRating ?? -1) || byTitle(a, b),
    critics: personalScores
      ? (a, b) => (personalScores[b.links["Rotten Tomatoes"]] ?? -1) -
        (personalScores[a.links["Rotten Tomatoes"]] ?? -1) || byTitle(a, b)
      : (a, b) => (a.criticsOrder ?? Infinity) - (b.criticsOrder ?? Infinity) || byTitle(a, b),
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
    query, genre, year, maximumRuntime, minimumRating, selectedServices.size, selectedCertificates.size,
  ].some(Boolean) && Number.isNaN(minimumCritics) && scope === "recent" && sort === "critics");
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
    const embedded = get("personal-catalogue");
    if (embedded) {
      const data = JSON.parse(embedded.textContent);
      catalogue = data.catalogue;
      personalScores = data.scores.tomatometer;
      get("tomatometer-filter").hidden = false;
    } else {
      const response = await fetch("catalogue.json");
      if (!response.ok) throw new Error("Catalogue HTTP " + response.status);
      catalogue = await response.json();
    }
    const checked = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
      .format(new Date(catalogue.availabilityChecked + "T00:00:00Z"));
    get("snapshot").textContent = (embedded ? "Personal gallery · " : "") + "Catalogue updated " + checked;
    addHeroPosters();
    populateCheckboxes(serviceChoices, catalogue.services, selectedServices);
    const available = new Set(catalogue.films.flatMap(ageRatings));
    if (certificateOrder.some(value => value !== "Not listed" && available.has(value))) {
      for (const value of selectedCertificates) {
        if (!available.has(value)) selectedCertificates.delete(value);
      }
      populateCheckboxes(certificateChoices, certificateOrder.filter(value => available.has(value)), selectedCertificates);
      get("certificate-filters").hidden = false;
      get("checkbox-filters").classList.add("with-certificates");
    } else {
      selectedCertificates.clear();
    }
    refreshSecondaryChoices();
    get("filter-choices").disabled = false;
    applyFilters();
    fields.query.addEventListener("input", () => applyFilters());
    fields.tomatometer.addEventListener("input", () => applyFilters());
    filters.addEventListener("change", (event) => {
      if (event.target === fields.query) return;
      if (event.target === fields.scope) refreshSecondaryChoices();
      const selected = checkboxGroups.get(event.target.parentElement?.parentElement);
      if (selected) {
        if (event.target.checked) selected.add(event.target.value);
        else selected.delete(event.target.value);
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
      for (const selected of checkboxGroups.values()) selected.clear();
      savePreferences();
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

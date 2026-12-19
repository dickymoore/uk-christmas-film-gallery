"""Build the web export from a public-metadata catalogue and local critic scores."""

import argparse
import json
from pathlib import Path
import re


PUBLIC_FIELDS = (
    "title", "year", "special", "services", "poster", "links", "genres",
    "runtime", "tmdbRating",
)
HEADER_FIELDS = ("availabilityChecked", "recentFrom", "recentThrough")
LINKS = {
    "IMDb": re.compile(r"https://www\.imdb\.com/title/tt\d{7,10}/"),
    "Rotten Tomatoes": re.compile(r"https://www\.rottentomatoes\.com/m/[a-z0-9_-]+", re.I),
    "TMDB": re.compile(r"https://www\.themoviedb\.org/movie/[1-9]\d{0,9}"),
    "BBFC": re.compile(r"https://www\.bbfc\.co\.uk/release/[a-z0-9-]+", re.I),
}
BBFC_RATINGS = ("U", "PG", "12A", "12", "15", "18", "R18")
STREAMING_RATING = re.compile(r"(?:U|PG|12A|12|15|18|R18|ALL|(?:[0-9]|1[0-8])\+)")
STREAMING_RATING_LINKS = {
    "Netflix": r"https://www\.netflix\.com/gb/title/\d+",
    "Prime Video": r"https://www\.primevideo\.com/detail/[A-Z0-9]{10,26}\?tr=gb",
    "Disney+": r"https://www\.disneyplus\.com/en-gb/(?:browse/entity-[A-Za-z0-9-]+|movies/[A-Za-z0-9/_-]+)",
    "Apple TV": r"https://tv\.apple\.com/gb/movie/[A-Za-z0-9_-]+/umc\.cmc\.[A-Za-z0-9]+",
    "NOW": r"https://www\.nowtv\.com/watch/[A-Za-z0-9/_-]+",
    "Sky": r"https://www\.sky\.com/watch/(?:programme|title)/[A-Za-z0-9/_-]+",
    "BBC iPlayer": r"https://www\.bbc\.co\.uk/iplayer/(?:episode|programme)/[A-Za-z0-9/_-]+",
    "HBO Max": r"https://www\.hbomax\.com/gb/[A-Za-z0-9/_-]+",
}
SERVICES = ("Netflix", "Prime Video", "HBO Max", "Disney+", "Apple TV", "NOW", "BBC iPlayer")
POSTER = re.compile(r"https://image\.tmdb\.org/t/p/w342/[A-Za-z0-9]+\.(jpg|png|webp)")


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def film_metadata(record):
    film = {field: record[field] for field in PUBLIC_FIELDS}
    film["links"] = {
        name: url for name, url in film["links"].items()
        if name in LINKS and isinstance(url, str) and LINKS[name].fullmatch(url)
    }
    if record.get("bbfcRating") in BBFC_RATINGS and "BBFC" in film["links"]:
        film["bbfcRating"] = record["bbfcRating"]
    else:
        film["links"].pop("BBFC", None)
    streaming = []
    for item in record.get("streamingAgeRatings", []):
        source, rating, url = item["source"], item["rating"], item["url"]
        if source in STREAMING_RATING_LINKS and STREAMING_RATING.fullmatch(rating) and re.fullmatch(STREAMING_RATING_LINKS[source], url):
            streaming.append({"source": source, "rating": rating, "url": url})
    if streaming:
        film["streamingAgeRatings"] = streaming
    if not isinstance(film["title"], str) or not film["title"].strip():
        raise ValueError("Expected a nonempty public film title.")
    if not all(service in SERVICES for service in film["services"]):
        raise ValueError("Unexpected service in the public film catalogue.")
    if film["poster"] is not None and not POSTER.fullmatch(film["poster"]):
        raise ValueError("Unexpected poster URL in the public film catalogue.")
    return film


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogue", type=Path, help="Public metadata catalogue JSON")
    parser.add_argument("scores", type=Path, help="Local Tomatometer export used to calculate order")
    inputs = parser.parse_args()
    source = load(inputs.catalogue)
    scores = load(inputs.scores)["tomatometer"]
    films = [film_metadata(record) for record in source["films"]]

    ranked = []
    for film in films:
        score = scores.get(film["links"].get("Rotten Tomatoes"))
        if type(score) is int and 0 <= score <= 100:
            ranked.append((score, film))
    ranked.sort(key=lambda item: (-item[0], item[1]["title"].casefold(), item[1]["year"]))
    for position, (_, film) in enumerate(ranked, start=1):
        film["criticsOrder"] = position

    output = {key: source[key] for key in HEADER_FIELDS}
    output["services"] = list(SERVICES)
    output["films"] = films
    outpath = Path(__file__).resolve().parent / "docs" / "catalogue.json"
    temporary = outpath.with_suffix(".tmp")
    temporary.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    temporary.replace(outpath)
    print(f"Exported {len(films)} films with {len(ranked)} critics’ positions.")


if __name__ == "__main__":
    main()

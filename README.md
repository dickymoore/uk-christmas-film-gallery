# UK Christmas films

Browse recent Christmas films on UK streaming services. The default order uses available Rotten Tomatoes critics’ scores and lists unranked films afterwards. Ties are ordered by title and release year. Film cards link to rating sources. The seven service checkboxes start unticked and show all services. Tick any number to show films available on at least one of them. Service selections and hidden films are saved in this browser. Use View hidden to restore a film.

BBFC age ratings appear as plain text with a link to the corresponding BBFC release. The age checkboxes also start unticked. “Not listed” shows films without a BBFC classification in the catalogue. Age selections are saved in this browser.

## Refresh the public catalogue

Run the metadata export and personal-use Tomatometer export from the source checkout. Keep both input files outside this repository.

    python export_public.py PATH_TO_PUBLIC_METADATA_JSON PATH_TO_LOCAL_TOMATOMETER_JSON

The script writes docs/catalogue.json with catalogue metadata, title links and the critics’ sort positions. Review that file before committing. GitHub Pages deploys the docs directory from main.

Preview locally with the command below, then open http://localhost:8000.

    python -m http.server 8000 --directory docs

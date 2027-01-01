# UK Christmas films

Browse recent Christmas films on UK streaming services. The default order uses available Rotten Tomatoes critics’ scores and lists unranked films afterwards. Ties are ordered by title and release year. Film cards link to rating sources. The seven service checkboxes start unticked and show all services. Tick any number to show films available on at least one of them. Service selections and hidden films are saved in this browser. Use View hidden to restore a film.

Age ratings appear as plain text with links to the BBFC release or the UK service listing. The age checkboxes start unticked and use the labels shown by those sources. A film with more than one rating can match more than one checkbox. “Not listed” shows films with no age rating in the catalogue. Age selections are saved in this browser.

## Refresh the public catalogue

Run the metadata export and personal-use Tomatometer export from the source checkout. Keep both input files outside this repository.

    python export_public.py PATH_TO_PUBLIC_METADATA_JSON PATH_TO_LOCAL_TOMATOMETER_JSON

The script writes docs/catalogue.json with catalogue metadata, title links and the critics’ sort positions. Review that file before committing. The [live Christmas films catalogue](https://dickymoore.co.uk/christmas-films/) is published through the personal site. GitHub Pages was retired on 31 December 2026. Changes here need a reviewed import and personal site deployment.

Preview locally with the command below, then open http://localhost:8000.

    python -m http.server 8000 --directory docs

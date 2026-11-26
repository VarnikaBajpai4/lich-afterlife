# catalogue

JSON that the Lich web app and CLI read: `index.json` lists every revival, and one entry file per revival gives its versions and status.

`publish.yml` rebuilds these files after each merge, and `nightly.yml` updates each revival's status. Do not edit them by hand.

The file format is the catalogue entry JSON Schema in `packages/core` in the Lich repo.

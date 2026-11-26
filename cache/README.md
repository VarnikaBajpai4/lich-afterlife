# cache

npm registry metadata, one file per package: `cache/npm/<package>.json`. `nightly.yml` refreshes it every night. The Lich web API reads it, so a scan makes fewer calls to the npm registry.

Do not edit these files by hand.

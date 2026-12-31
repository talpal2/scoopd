# The US shop list

Scoop'd keeps its own copy of [Overture Maps'](https://overturemaps.org/) US ice cream shops in the
`shop_directory` table, about 42,000 shops and 20 MB. Search, the Shops tab and the closest shops look there first, so
they find shops the live map misses, need fewer map lookups and forgive typos.

It is separate from `makers`. A shop is copied into `makers` only when someone logs a scoop there, so changing or
removing shops here never touches anyone's scoops, even when a shop closes.

## Files

- `download.py` gets every US place that could sell ice cream from Overture's newest monthly release. It needs no key.
- `clean.js` keeps real, open shops with a full address, each one once. It uses the app's own
  `src/lib/iceCreamFilter.js`, so the list and the live map follow the same rules. `make-csv.js` runs it.
- `corrections.js` is where we fix Overture's mistakes by hand, such as a shop that has a new name. `clean.js`
  applies it on every update.
- `src/constants/shopChains.js` in the app lists the chains we checked. `clean.js` puts a shop in one when its name and
  its website both match, so new branches join by themselves. Those are kept even if Overture calls them burger places,
  like Culver's. To add a chain, compare the number of shops found with how many it really has, and check that every shop
  with that name and website really is part of it. Then add it there, publish, and run the update.
- `find-chains.js` makes chains from shops that aren't in one of those, without anyone checking: three or more shops at
  different addresses with the same name and the same website, which has that name in it and is hardly used by others.
  The update's page on GitHub lists them. If one is wrong, add its website or name to `NOT_CHAINS` in `corrections.js`,
  publish, and run the update.
- `add-chains.sql` adds the column for that to a database made before it existed.
- `update.sql` replaces the table's contents, all or nothing. It stops and changes nothing when the new list looks
  wrong: under 30,000 shops, 15% smaller, 25% bigger, or more than a quarter of the shops gone.
- `setup.sql` makes the table and its search function. Run it once per database.
- `create-update-key.sql` makes the password the monthly job uses. That key can only change this one table.

`.github/workflows/update-shop-list.yml` runs it all on live on the 28th of each month. To run it by hand, open
Actions, "Update the shop list", "Run workflow", and choose practice or live. It needs the secrets
`SHOP_LIST_PASSWORD_LIVE` and `SHOP_LIST_PASSWORD_PRACTICE`.

## Good to know

- The nightly backups leave out this table's rows, because it can be downloaded again.
- Google Maps can't be used for this. Its terms don't allow downloading or saving its shops.
- Overture's places come under permissive licenses (CDLA Permissive 2.0, Apache 2.0 and CC0). The maps in the app
  credit it (`src/constants/mapCredits.js`).

DEST=docs
mkdir -p $DEST
npx uglify-js -o $DEST/index.js --compress --mangle -- index.js
npx uglify-js -o $DEST/sqlite.js --compress --mangle -- sqlite.js
cp sqlite.wasm $DEST/
cp index.html $DEST/index.html
mkdir -p $DEST/db
cp -f /media/andrew/OCZ/source2026/optasql/db/summary.*.db $DEST/db/
#cp -f /media/andrew/OCZ/source2023/just-js/optasql/summary.*.db $DEST/db/
#cp -f /media/andrew/OCZ/source2023/just-js/optasql/summary.*.db ./db
#cp db/*.db $DEST/db/
cp android-icon-192x192.png $DEST/
cp site.webmanifest $DEST/

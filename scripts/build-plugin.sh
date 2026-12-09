#!/bin/sh
# Builds dist/koranga-leads.zip (the WordPress plugin) from connector/wordpress/koranga-leads.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/koranga-leads.zip
(cd connector/wordpress && zip -rqX ../../dist/koranga-leads.zip koranga-leads -x '*.DS_Store')
ver=$(sed -n 's/^ \* Version: *//p' connector/wordpress/koranga-leads/koranga-leads.php)
# The panel serves the same file at /dl/koranga-leads.zip, so a site can be set up from a link.
mkdir -p panel/public/dl
cp dist/koranga-leads.zip panel/public/dl/koranga-leads.zip
echo "dist/koranga-leads.zip (version $ver), also panel/public/dl/koranga-leads.zip"

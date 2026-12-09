#!/bin/sh
# Builds dist/koranga-leads.zip (the WordPress plugin) from connector/wordpress/koranga-leads.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/koranga-leads.zip
(cd connector/wordpress && zip -rqX ../../dist/koranga-leads.zip koranga-leads -x '*.DS_Store')
ver=$(sed -n 's/^ \* Version: *//p' connector/wordpress/koranga-leads/koranga-leads.php)
echo "dist/koranga-leads.zip (version $ver)"

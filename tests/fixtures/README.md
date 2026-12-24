# Community match snapshots used by the unit tests.
#
# `active-sample.json` holds three trimmed rows captured from the public
# Deadlock API `GET /v1/matches/active` feed (https://api.deadlock-api.com):
#   - match 159342579: Ranked, normal mode, ROW region
#   - match 159343462: Unranked, Street Brawl (4v4), ROW region
#   - match 159341449: Unranked, normal mode, ROW region
# The rows retain the public fields returned by the feed. No Steam persona
# names or profile data are included — just public account ids and hero ids.

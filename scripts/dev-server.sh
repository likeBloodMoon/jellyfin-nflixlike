#!/usr/bin/env bash
# Spins up a throwaway Jellyfin server with a generated (original, made-up) demo
# library, so skins can be previewed and tested end to end.
#
#   bash scripts/dev-server.sh            # start on http://localhost:8096 (user demo / demo)
#   bash scripts/dev-server.sh stop       # remove the container and data
#
# Needs: docker, ffmpeg, curl, python3.  Image: jellyfin/jellyfin (override with JF_IMAGE).
set -euo pipefail
NAME=${JF_CONTAINER:-nflixlike-jellyfin}
DATA=${JF_DATA:-${TMPDIR:-/tmp}/nflixlike-jellyfin}
IMAGE=${JF_IMAGE:-jellyfin/jellyfin:latest}
B=${JF_URL:-http://localhost:8096}

if [[ "${1:-}" == "stop" ]]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$DATA"; echo "stopped"; exit 0
fi

FONT=$(fc-match -f '%{file}' 'sans:bold' 2>/dev/null || true)
mkdir -p "$DATA"/{config,cache,media/movies,media/shows}
cd "$DATA/media"

art() { # dir title year c0 c1
  local d=$1 t=$2 y=$3 c0=$4 c1=$5 txt=""
  mkdir -p "$d"
  [[ -n "$FONT" ]] && txt=",drawtext=fontfile=$FONT:text='$t':fontcolor=white:fontsize=54:x=(w-tw)/2:y=h*0.72,drawtext=fontfile=$FONT:text='$y':fontcolor=white@0.7:fontsize=30:x=(w-tw)/2:y=h*0.72+80"
  ffmpeg -loglevel error -y -f lavfi -i "gradients=s=600x900:c0=$c0:c1=$c1:x0=0:y0=0:x1=600:y1=900:d=1" -frames:v 1 -vf "null$txt" "$d/poster.jpg"
  ffmpeg -loglevel error -y -f lavfi -i "gradients=s=1920x1080:c0=$c0:c1=$c1:x0=1920:y0=0:x1=0:y1=1080:d=1" -frames:v 1 "$d/backdrop.jpg"
}
clip() { ffmpeg -loglevel error -y -f lavfi -i "gradients=s=640x360:c0=$2:c1=$3:d=6:speed=0.02" -f lavfi -i "sine=f=220:d=6" -c:v libx264 -preset ultrafast -c:a aac -shortest "$1"; }

movie() { # title year c0 c1 genre plot
  local d="movies/$1 ($2)"
  [[ -f "$d/movie.nfo" ]] && return
  art "$d" "$1" "$2" "$3" "$4"; clip "$d/$1 ($2).mkv" "$3" "$4"
  cat > "$d/movie.nfo" <<N
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<movie><title>$1</title><year>$2</year><genre>$5</genre><plot>$6</plot><tagline>$6</tagline><rating>$((6 + RANDOM % 4)).$((RANDOM % 10))</rating><mpaa>PG-13</mpaa></movie>
N
}
show() { # title year c0 c1 genre plot
  local d="shows/$1"
  [[ -f "$d/tvshow.nfo" ]] && return
  art "$d" "$1" "$2" "$3" "$4"; mkdir -p "$d/Season 01"
  cat > "$d/tvshow.nfo" <<N
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<tvshow><title>$1</title><year>$2</year><genre>$5</genre><plot>$6</plot><rating>8.1</rating></tvshow>
N
  for e in 1 2 3 4; do
    clip "$d/Season 01/$1 S01E0$e.mkv" "$3" "$4"
    printf '<?xml version="1.0" encoding="UTF-8"?>\n<episodedetails><title>Chapter %s</title><season>1</season><episode>%s</episode><plot>Episode %s of %s.</plot></episodedetails>\n' $e $e $e "$1" > "$d/Season 01/$1 S01E0$e.nfo"
  done
}
movie "Neon Harbor" 2024 0x0f766e 0x22d3ee Thriller "A dock worker uncovers a smuggling ring hidden beneath a glowing port city."
movie "Paper Moons" 2023 0x4c1d95 0xa78bfa Drama "Two estranged sisters reunite to finish their late father's planetarium."
movie "The Long Static" 2022 0x1e293b 0x64748b "Science Fiction" "A radio operator hears a signal from a station that closed forty years ago."
movie "Saltwater Kings" 2021 0x0c4a6e 0x38bdf8 Adventure "A ragtag crew races across the archipelago for a sunken crown."
movie "Velvet Circuit" 2025 0x831843 0xf472b6 Action "An underground racer is pulled into one last run through the city grid."
movie "Quiet Orchard" 2020 0x14532d 0x4ade80 Family "A family inherits an orchard where the trees remember everything."
movie "Glass Atlas" 2024 0x312e81 0x818cf8 Mystery "A cartographer finds a map of places that do not exist yet."
movie "Ember Line" 2023 0x7c2d12 0xfb923c Western "A train guard must protect the last shipment crossing the burning plains."
movie "Low Orbit" 2025 0x0f172a 0x22d3ee "Science Fiction" "Stranded on a failing station, a mechanic negotiates with the station AI."
movie "Hollow Bells" 2019 0x3f3f46 0xa1a1aa Horror "A bell foundry town rings at midnight, but nobody is pulling the ropes."
movie "Copper Sky" 2022 0x78350f 0xfbbf24 Comedy "A failed weatherman starts predicting the future by accident."
movie "Northbound" 2021 0x164e63 0x67e8f9 Documentary "Following a migratory route across three continents."
show "Signal Fires" 2024 0x1e3a8a 0x60a5fa Drama "Lighthouse keepers along a remote coast pass coded messages during a long winter."
show "Midnight Kitchen Club" 2023 0x581c87 0xe879f9 Comedy "Night-shift cooks run a secret supper club out of a closed diner."
show "Terraform" 2025 0x064e3b 0x34d399 "Science Fiction" "The first generation born on a terraformed moon questions the founders."

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --network host \
  -v "$DATA/config:/config" -v "$DATA/cache:/cache" -v "$DATA/media:/media:ro" "$IMAGE" >/dev/null
echo -n "waiting for Jellyfin"
# (capture first: "curl | grep -q" can fail under pipefail when grep exits early)
INFO=""
for _ in $(seq 1 120); do
  INFO=$(curl -sf "$B/System/Info/Public" 2>/dev/null || true)
  [[ "$INFO" == *[Ss]tartupWizardCompleted* ]] && break; echo -n .; sleep 2
done; echo; sleep 3

H='Content-Type: application/json'
# curl with retries: on first start Jellyfin answers once, then briefly returns to
# its "loading" state (HTTP 503) while it finishes initialising.
req() {
  local out
  for _ in $(seq 1 30); do
    if out=$(curl -sSf "$@" 2>&1); then printf '%s' "$out"; return 0; fi
    sleep 2
  done
  echo "request failed: curl $* -> $out" >&2; return 1
}
AUTH='MediaBrowser Client="nflixlike-dev", Device="cli", DeviceId="nflixlike-dev", Version="1.0"'
INFO=$(req "$B/System/Info/Public")
if [[ "$(tr -d ' ' <<<"$INFO")" == *'tartupWizardCompleted":false'* ]]; then
  sleep 3
  req -X POST "$B/Startup/Configuration" -H "$H" -d '{"UICulture":"en-US","MetadataCountryCode":"US","PreferredMetadataLanguage":"en"}'
  req "$B/Startup/User" >/dev/null
  req -X POST "$B/Startup/User" -H "$H" -d '{"Name":"demo","Password":"demo"}'
  req -X POST "$B/Startup/RemoteAccess" -H "$H" -d '{"EnableRemoteAccess":true,"EnableAutomaticPortMapping":false}'
  req -X POST "$B/Startup/Complete"
fi
# Jellyfin can briefly refuse logins right after the wizard finishes: retry.
TOK=""
for _ in $(seq 1 30); do
  TOK=$(curl -sf -X POST "$B/Users/AuthenticateByName" -H "$H" -H "Authorization: $AUTH" -d '{"Username":"demo","Pw":"demo"}' \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["AccessToken"])' 2>/dev/null) && [[ -n "$TOK" ]] && break
  sleep 2
done
[[ -n "$TOK" ]] || { echo "could not log in to Jellyfin" >&2; exit 1; }
A="Authorization: $AUTH, Token=\"$TOK\""
FOLDERS=$(req "$B/Library/VirtualFolders" -H "$A")
if [[ "$FOLDERS" != *Movies* ]]; then
  req -X POST "$B/Library/VirtualFolders?name=Movies&collectionType=movies&refreshLibrary=false" -H "$A" -H "$H" -d '{"LibraryOptions":{"PathInfos":[{"Path":"/media/movies"}]}}'
  req -X POST "$B/Library/VirtualFolders?name=Shows&collectionType=tvshows&refreshLibrary=true" -H "$A" -H "$H" -d '{"LibraryOptions":{"PathInfos":[{"Path":"/media/shows"}]}}'
fi
echo -n "scanning library"
for _ in $(seq 1 60); do
  n=$(curl -sf "$B/Items/Counts" -H "$A" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["MovieCount"]+d["EpisodeCount"])')
  [[ "$n" -ge 24 ]] && break; echo -n .; sleep 2
done; echo
# Partially watch a few items so "Continue Watching" shows up
USER_ID=$(req "$B/Users/Me" -H "$A" | python3 -c 'import sys,json;print(json.load(sys.stdin)["Id"])')
for id in $(curl -sf "$B/Items?Recursive=true&IncludeItemTypes=Movie,Episode&Limit=5&userId=$USER_ID" -H "$A" | python3 -c 'import sys,json;[print(i["Id"]) for i in json.load(sys.stdin)["Items"]]'); do
  curl -sf -X POST "$B/UserItems/$id/UserData?userId=$USER_ID" -H "$A" -H "$H" -d '{"PlaybackPositionTicks":30000000,"IsFavorite":true}' >/dev/null
done
echo "Jellyfin ready at $B  (user: demo / password: demo)"

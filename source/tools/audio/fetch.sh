# downloads every job in jobs.txt that is not in raw/ yet
cd "$(dirname "$0")"; B=https://d8j0ntlcm91z4.cloudfront.net/user_3L5ba31zFcnITnl6pYpa6g0lIJg
while read n h; do [ -f raw/$n.mp3 ] || curl -sf -o raw/$n.mp3 $B/$h.mp3 || echo "fail $n"; done < jobs.txt

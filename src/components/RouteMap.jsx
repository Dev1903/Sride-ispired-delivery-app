import Icon from "./Icon.jsx";

const paths = [
  {
    id: 1,
    color: "#6956dc",
    d: "M 72 293 C 155 277 178 245 264 249 S 387 274 458 225 S 574 189 628 155 S 742 136 817 103 S 920 79 1017 49",
  },
  {
    id: 2,
    color: "#dc956c",
    d: "M 66 307 C 151 290 179 258 270 263 S 389 287 468 238 S 578 202 637 168 S 748 149 826 116 S 927 90 1028 61",
  },
  {
    id: 3,
    color: "#72aa91",
    d: "M 82 277 C 161 260 188 228 255 233 S 376 256 448 209 S 563 173 619 139 S 737 120 806 88 S 912 67 1004 36",
  },
];

function RouteMap({ requests, journey }) {
  return (
    <aside className="map-card">
      <div className="map-heading">
        <div>
          <b>Your route, in good company</b>
          <small>Real roads · thoughtful detours</small>
        </div>
        <span className="map-expand" title="Illustrative route overview">
          ↗
        </span>
      </div>
      <div className="map-visual">
        <svg
          className="map-svg"
          viewBox="0 0 1080 340"
          role="img"
          aria-label={`Illustrative route from ${journey.from} to ${journey.to} and sample delivery stops`}
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <pattern
              id="grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#e8e5df"
                strokeWidth="1"
                opacity=".65"
              />
            </pattern>
            <pattern
              id="mapDots"
              width="92"
              height="92"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="10" cy="60" r="2" fill="#dfdad2" />
              <circle cx="66" cy="16" r="1.5" fill="#dfdad2" />
              <circle cx="73" cy="77" r="1" fill="#dfdad2" />
            </pattern>
            <filter id="shadow">
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="4"
                floodColor="#6858a0"
                floodOpacity=".17"
              />
            </filter>
          </defs>
          <rect width="1080" height="340" fill="#f5f3ee" />
          <rect width="1080" height="340" fill="url(#grid)" />
          <rect width="1080" height="340" fill="url(#mapDots)" />
          <path
            d="M-30 146 C150 172 160 111 310 125 S480 165 586 117 S758 93 875 117 S1001 93 1100 99"
            fill="none"
            stroke="#e5e0d5"
            strokeWidth="15"
          />
          <path
            d="M-30 146 C150 172 160 111 310 125 S480 165 586 117 S758 93 875 117 S1001 93 1100 99"
            fill="none"
            stroke="#fff"
            strokeWidth="9"
          />
          <path
            d="M0 289 C200 252 285 291 433 244 S598 211 709 243 S893 212 1080 232"
            fill="none"
            stroke="#e5e0d5"
            strokeWidth="12"
          />
          <path
            d="M0 289 C200 252 285 291 433 244 S598 211 709 243 S893 212 1080 232"
            fill="none"
            stroke="#fff"
            strokeWidth="7"
          />
          {paths.map(
            (path, index) =>
              requests.some((r) => r.id === path.id) && (
                <path
                  key={path.id}
                  d={path.d}
                  fill="none"
                  stroke={path.color}
                  strokeWidth={index === 0 ? 4 : 3}
                  strokeLinecap="round"
                  strokeDasharray={index === 0 ? "0" : "6 7"}
                  opacity={index === 0 ? 1 : 0.82}
                />
              ),
          )}
          {requests.slice(0, 3).map((r, i) => {
            const pts = [
              { x: 270, y: 249 },
              { x: 520, y: 208 },
              { x: 750, y: 142 },
            ];
            const p = pts[i % pts.length];
            return (
              <g key={r.id} filter="url(#shadow)">
                <circle cx={p.x} cy={p.y} r="13" fill="#fff" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="9"
                  fill={["#6956dc", "#dc956c", "#72aa91"][i]}
                />
                <text
                  x={p.x}
                  y={p.y + 4}
                  textAnchor="middle"
                  fill="white"
                  fontSize="10"
                  fontWeight="700"
                >
                  {i + 1}
                </text>
              </g>
            );
          })}
          <g transform="translate(75 293)" filter="url(#shadow)">
            <circle r="17" fill="#352877" />
            <path
              d="M-5 5V-5h10v10M-8 0 0-7 8 0"
              fill="none"
              stroke="white"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </g>
          <g transform="translate(1017 49)" filter="url(#shadow)">
            <circle r="16" fill="#fff" />
            <circle r="11" fill="#dd825d" />
            <path
              d="M-4 3V-4h8v7M-6 0 0-6 6 0"
              fill="none"
              stroke="white"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
          <g
            fill="#a49d91"
            fontFamily="Inter, Arial, sans-serif"
            fontSize="11"
            fontWeight="600"
          >
            <text x="46" y="331">
              KOLKATA
            </text>
            <text x="966" y="25">
              DURGAPUR
            </text>
            <text x="515" y="120" transform="rotate(-22 515 120)">
              GRAND TRUNK ROAD · NH 19
            </text>
          </g>
        </svg>
        <div className="map-compass">
          N<br />↑
        </div>
      </div>
      <div className="map-legend">
        <span>
          <i className="legend-route" /> Sample journey
        </span>
        <span>
          <i className="legend-pickup" /> Sample stops
        </span>
        <span>
          <i className="legend-road" /> Major roads
        </span>
      </div>
      <div className="map-note">
        <span>
          <Icon name="spark" size={15} />
        </span>
        <div>
          <b>Matches can use road geometry.</b>
          <small>
            This preview uses sample routes; live routing needs a map provider.
          </small>
        </div>
      </div>
    </aside>
  );
}

export default RouteMap;

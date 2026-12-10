
# static-map

Static Map is a Node.js service that generates static images of
Leaflet maps using URL parameters.

It uses Express, EJS, Leaflet and Playwright to render maps
in a headless Chromium browser and return them as PNG images.

## Features

- Generate static map images through HTTP requests.
- Latitude, longitude and zoom configurable through URL parameters.
- Leaflet maps with OpenStreetMap tiles.
- Marker automatically positioned at the requested coordinates.
- PNG image output.
- Chromium browser instance reused between requests.
- Isolated browser page for each request.
- Configurable rendering concurrency.
- In-memory image generation without temporary files.

## Requirements

- Node.js 18 or later.
- npm.
- Chromium (installed through Playwright).

## Installation

Clone the repository:

```bash
git clone <repository-url>
cd static-map
```

Install dependencies:

```bash
npm install
```

Install Chromium:

```bash
npx playwright install chromium
```

## Dependencies

The project uses:

- express: HTTP server and routing.
- ejs: HTML template rendering.
- playwright: Headless Chromium browser automation.
- leaflet: Interactive map rendering.
- OpenStreetMap: Map tile provider.

Install the Node.js dependencies:

```bash
npm install express ejs playwright
```

## Running

Start the server:

```bash
node server.js
```

By default, the server listens on port 8080.

You can configure the port using the PORT environment variable:

```bash
PORT=3000 node server.js
```

## Quick Example

Request:

```text
http://localhost:8080/static-map/?lat=-23.552349&long=-46.653309&zoom=18
```

The service returns a PNG image containing the map centered
at the requested coordinates.

## URL Parameters

| Parameter | Description | Default |
|-----------|-------------|---------|
| lat | Latitude (-90 to 90) | Required |
| long | Longitude (-180 to 180) | Required |
| zoom | Map zoom level (1 to 21) | 18 |

## Example in HTML

```html
<img
    src="http://localhost:8080/static-map/?lat=-23.552349&long=-46.653309&zoom=18"
    alt="Static Map"
/>
```

## Rendering Configuration

The default image dimensions are:

- Width: 400 pixels.
- Height: 300 pixels.

The default maximum number of simultaneous map renderings is 4.

The service also supports up to 50 waiting requests before
returning HTTP 503.

## HTTP Responses

| Status | Description |
|--------|-------------|
| 200 | Map successfully generated |
| 400 | Invalid coordinates or zoom |
| 500 | Map rendering error |
| 503 | Rendering queue is full |

## Map Tiles and Attribution

Map tiles are provided by OpenStreetMap.

Please respect the OpenStreetMap Tile Usage Policy:

https://operations.osmfoundation.org/policies/tiles/

OpenStreetMap attribution is included in generated images.

## License

This project is licensed under the MIT License.

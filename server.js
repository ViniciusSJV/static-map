
const express = require('express');
const path = require('path');
const { chromium } = require('playwright');

const app = express();
const router = express.Router();

const PORT = Number(process.env.PORT) || 8080;

const MAP_WIDTH = 400;
const MAP_HEIGHT = 300;

const MAX_CONCURRENT_RENDERS = 4;
const MAX_WAITING_REQUESTS = 50;
const RENDER_TIMEOUT = 20000;

const USER_AGENT =
    'Mozilla/5.0 (iPhone; U; CPU iPhone OS 3_2 like Mac OS X; en-us)' +
    ' AppleWebKit/531.21.20 (KHTML, like Gecko) Mobile/7B298g';

let browser = null;
let browserPromise = null;

let activeRenders = 0;
const waitingRequests = [];

// Configuração do EJS.
app.set('view engine', 'ejs');
app.engine('html', require('ejs').renderFile);

// Inicializa ou reutiliza o Chromium.
async function getBrowser() {
    if (browser && browser.isConnected()) {
        return browser;
    }

    if (browserPromise) {
        return browserPromise;
    }

    browserPromise = chromium.launch({
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-dev-shm-usage'
        ]
    });

    try {
        browser = await browserPromise;

        browser.on('disconnected', () => {
            browser = null;
        });

        return browser;
    } finally {
        browserPromise = null;
    }
}

// Controle de concorrência.
function createRelease() {
    let released = false;

    return () => {
        if (released) return;

        released = true;

        const next = waitingRequests.shift();

        if (next) {
            // Transfere o slot diretamente para a próxima requisição.
            next(createRelease());
        } else {
            activeRenders--;
        }
    };
}

function acquireRenderSlot() {
    if (activeRenders < MAX_CONCURRENT_RENDERS) {
        activeRenders++;

        return Promise.resolve(createRelease());
    }

    if (waitingRequests.length >= MAX_WAITING_REQUESTS) {
        const error = new Error('Render queue is full.');
        error.statusCode = 503;

        return Promise.reject(error);
    }

    return new Promise(resolve => {
        waitingRequests.push(resolve);
    });
}

// Validação das coordenadas.
function validateCoordinates(query) {
    const lat = Number(query.lat);
    const long = Number(query.long);
    const zoom = Number(query.zoom ?? 18);

    if (
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        !Number.isFinite(long) ||
        long < -180 ||
        long > 180 ||
        !Number.isInteger(zoom) ||
        zoom < 1 ||
        zoom > 21
    ) {
        return null;
    }

    return { lat, long, zoom };
}

// Endpoint de geração do mapa.
router.get('/static-map', async (req, res) => {
    const coordinates = validateCoordinates(req.query);

    if (!coordinates) {
        return res.status(400).json({
            error: 'Invalid latitude, longitude or zoom.'
        });
    }

    let releaseSlot = null;
    let page = null;

    try {
        // Reserva um slot de renderização.
        releaseSlot = await acquireRenderSlot();

        // Renderiza o HTML usando EJS.
        const html = await new Promise((resolve, reject) => {
            app.render(
                path.join(__dirname, 'static-map.html'),
                coordinates,
                (err, renderedHtml) => {
                    if (err) {
                        return reject(err);
                    }

                    resolve(renderedHtml);
                }
            );
        });

        // Reutiliza o Chromium.
        const instance = await getBrowser();

        // Cada requisição recebe sua própria página.
        page = await instance.newPage({
            viewport: {
                width: MAP_WIDTH,
                height: MAP_HEIGHT
            },
            deviceScaleFactor: 1,
            userAgent: USER_AGENT
        });

        page.setDefaultTimeout(RENDER_TIMEOUT);

        // Carrega o HTML.
        await page.setContent(html, {
            waitUntil: 'domcontentloaded',
            timeout: RENDER_TIMEOUT
        });

        // Aguarda o Leaflet e os tiles do mapa.
        await page.waitForFunction(
            () => window.__MAP_READY__ === true,
            null,
            { timeout: RENDER_TIMEOUT }
        );

        // Gera a imagem diretamente em memória.
        const image = await page.screenshot({
            type: 'png',
            fullPage: false,
            animations: 'disabled'
        });

        if (res.destroyed) {
            return;
        }

        res.set({
            'Content-Type': 'image/png',
            'Content-Length': image.length,
            'Cache-Control': 'public, max-age=300'
        });

        res.status(200).send(image);

    } catch (err) {
        console.error('Error generating static map:', err);

        if (!res.headersSent && !res.destroyed) {
            res.status(err.statusCode || 500).json({
                error: err.statusCode === 503
                    ? 'Map rendering service is busy.'
                    : 'Unable to generate map.'
            });
        }

    } finally {
        if (page) {
            await page.close().catch(err => {
                console.error('Error closing page:', err);
            });
        }

        // Libera o slot independentemente do resultado.
        if (releaseSlot) {
            releaseSlot();
        }
    }
});

app.use('/', router);

// Inicialização e encerramento do servidor.
async function start() {
    // Garante que o Chromium esteja disponível antes de aceitar requisições.
    await getBrowser();

    const server = app.listen(PORT, () => {
        console.log(`Static Map running on port ${PORT}`);
        console.log(`Example: http://localhost:${PORT}/static-map?lat=-23.552349&long=-46.653309&zoom=18`);
    });

    let shuttingDown = false;

    async function shutdown() {
        if (shuttingDown) return;

        shuttingDown = true;

        console.log('Shutting down Static Map...');

        server.close(async () => {
            if (browser) {
                await browser.close().catch(console.error);
                browser = null;
            }

            console.log('Server stopped.');
        });
    }

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
}

start().catch(err => {
    console.error('Failed to start server:', err);
    process.exitCode = 1;
});

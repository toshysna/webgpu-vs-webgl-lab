// ---------------------------------------------------------
// hdri-loader.js
// Charge un fichier .hdr (RGBE) et renvoie une texture WebGPU
// ---------------------------------------------------------

// Petit parseur HDR (RGBE → float32)
function parseHDR(arrayBuffer) {
    const data = new Uint8Array(arrayBuffer);
    let pos = 0;

    // Lire l'en-tête
    function readLine() {
        let line = "";
        while (pos < data.length) {
            const c = data[pos++];
            if (c === 10) break; // '\n'
            line += String.fromCharCode(c);
        }
        return line;
    }

    let line = readLine();
    if (!line.startsWith("#?RADIANCE")) {
        throw new Error("Fichier HDR invalide");
    }

    // Lire jusqu'à la ligne vide
    while (true) {
        line = readLine();
        if (line.length === 0) break;
    }

    // Lire la résolution
    line = readLine();
    const match = line.match(/-Y (\d+) \+X (\d+)/);
    const height = parseInt(match[1]);
    const width  = parseInt(match[2]);

    const scanlineWidth = width;
    const numScanlines  = height;

    const rgbe = new Uint8Array(width * height * 4);
    let offset = 0;

    for (let y = 0; y < numScanlines; y++) {
        const r = data[pos++];
        const g = data[pos++];
        const b = data[pos++];
        const e = data[pos++];

        if (r !== 2 || g !== 2 || (b & 0x80)) {
            // Pas RLE → fallback
            rgbe[offset++] = r;
            rgbe[offset++] = g;
            rgbe[offset++] = b;
            rgbe[offset++] = e;
            continue;
        }

        const scanline = new Uint8Array(scanlineWidth * 4);

        for (let channel = 0; channel < 4; channel++) {
            let i = 0;
            while (i < scanlineWidth) {
                const c = data[pos++];
                if (c > 128) {
                    const count = c - 128;
                    const value = data[pos++];
                    for (let j = 0; j < count; j++) {
                        scanline[i++] = value;
                    }
                } else {
                    const count = c;
                    for (let j = 0; j < count; j++) {
                        scanline[i++] = data[pos++];
                    }
                }
            }
            for (let x = 0; x < scanlineWidth; x++) {
                rgbe[(y * scanlineWidth + x) * 4 + channel] =
                    scanline[x];
            }
        }
    }

    // Convertir RGBE → float32
    const floatData = new Float32Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const r = rgbe[i * 4 + 0];
        const g = rgbe[i * 4 + 1];
        const b = rgbe[i * 4 + 2];
        const e = rgbe[i * 4 + 3];

        if (e > 0) {
            const f = Math.pow(2.0, e - 128.0) / 255.0;
            floatData[i * 4 + 0] = r * f;
            floatData[i * 4 + 1] = g * f;
            floatData[i * 4 + 2] = b * f;
            floatData[i * 4 + 3] = 1.0;
        } else {
            floatData[i * 4 + 0] = 0;
            floatData[i * 4 + 1] = 0;
            floatData[i * 4 + 2] = 0;
            floatData[i * 4 + 3] = 1;
        }
    }

    return {
        width,
        height,
        dataFloat: floatData
    };
}

// ---------------------------------------------------------
// Fonction principale : charge un HDRI et crée une texture WebGPU
// ---------------------------------------------------------
export async function loadHDRI(device, url) {
    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();

    const hdr = parseHDR(arrayBuffer);

    const texture = device.createTexture({
        size: [hdr.width, hdr.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });

    device.queue.writeTexture(
        { texture },
        hdr.dataFloat,
        { bytesPerRow: hdr.width * 8 },
        { width: hdr.width, height: hdr.height }
    );

    return texture;
}

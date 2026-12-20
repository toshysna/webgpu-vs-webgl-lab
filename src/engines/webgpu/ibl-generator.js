// ---------------------------------------------------------
// ibl-generator.js
// V1 simplifiée : réutilise l'HDRI equirectangulaire comme env map
// ---------------------------------------------------------

// Cette version ne fait PAS encore :
// - conversion equirect -> cubemap
// - irradiance diffuse
// - specular prefiltered
// - BRDF LUT
//
// Elle te donne juste un "envMap" basé sur ton HDRI,
// que tu peux déjà utiliser dans ton shader pour sampler l'environnement.

export async function generateIBL(device, envEquirect) {
    // On considère pour l’instant :
    // - envDiffuse  = envEquirect
    // - envSpecular = envEquirect
    // - brdfLUT     = petite texture 1x1 neutre (fallback)

    // Fallback BRDF LUT 1x1 (valeur neutre)
    const brdfLUT = device.createTexture({
        size: [1, 1],
        format: "rg16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });

    // Valeur neutre approximative (0.5, 0.5)
    const brdfData = new Float32Array([0.5, 0.5]);
    device.queue.writeTexture(
        { texture: brdfLUT },
        brdfData,
        { bytesPerRow: 2 * 2 }, // 2 channels * 2 bytes (16 bits) ≈ simplifié
        { width: 1, height: 1 }
    );

    return {
        envDiffuse: envEquirect,
        envSpecular: envEquirect,
        brdfLUT
    };
}

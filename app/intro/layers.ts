// Las dos capas de la escena, en AVIF y en WebP: `tall` es la mitad central,
// para teléfonos en vertical; `wide`, la postal entera. Los archivos están en
// public/intro, con la huella de su contenido en el nombre.
// Lo genera scripts/intro-assets.mjs; no se edita a mano.
export const layers = {
  far: {
    tall: {
      avif: "/intro/bg-m.23c2ec72d7.avif",
      webp: "/intro/bg-m.e6be93096a.webp",
    },
    wide: {
      avif: "/intro/bg-d.82d74d816a.avif",
      webp: "/intro/bg-d.bc79318b2c.webp",
    },
  },
  near: {
    tall: {
      avif: "/intro/fg-m.2edabd9607.avif",
      webp: "/intro/fg-m.16f29ced4a.webp",
    },
    wide: {
      avif: "/intro/fg-d.f2030bf6e5.avif",
      webp: "/intro/fg-d.c8fa21feee.webp",
    },
  },
};

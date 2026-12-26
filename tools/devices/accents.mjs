// One colour per brand, for a layout to tint a screen or a highlight with.
// Black, white and very dark brand colours are swapped for one that can be seen
// on a dark screen. Looked up by logo first, then brand, then category.

export const accents = {
  // By logo
  'playstation': '#0070d1', 'playstation-2': '#0070d1', 'playstation-3': '#0070d1',
  'playstation-4': '#0070d1', 'playstation-5': '#0070d1', 'xbox': '#107c10',
  'nintendo': '#e60012', 'nintendo-switch': '#e60012', 'nintendo-switch-1': '#e60012',
  'steam': '#1a9fff', 'steam-deck': '#1a9fff', 'atari': '#e4202e', 'sega': '#0089cf',
  'republic-of-gamers': '#ff0029', 'lenovo': '#e2231a', 'msi': '#ff0000', 'nvidia': '#76b900',
  'amd': '#ed1c24', 'intel': '#0071c5', 'apple': '#a2aaad', 'apple-tv': '#a2aaad',
  'amazon-fire-tv': '#fc4c01', 'roku': '#8a4bc9', 'google': '#4285f4', 'google-tv': '#4285f4',
  'google-cast': '#4285f4', 'google-chrome': '#4285f4', 'android': '#34a853', 'walmart': '#0071dc',
  'xiaomi': '#ff6900', 'sky': '#0072c9', 'now': '#00a5a0', 'virgin-media': '#ed1a37', 'bt': '#7b2fd0',
  'orange': '#ff7900', 'deutsche-telekom': '#e20074', 'vodafone': '#e60000', 'movistar': '#019df4',
  'ziggo': '#f48c00', 'foxtel': '#eb5205', 'telstra': '#0099f8', 'airtel': '#e40000', 'jio': '#2f56d9',
  'verizon': '#cd040b', 'panasonic': '#1a6fd4', 'sony': '#8f98a3', 'lg': '#c4003f', 'samsung': '#2f5be0',
  'oppo': '#2f9e58', 'sonos': '#c9a37a', 'bose': '#8f98a3', 'jbl': '#ff3300', 'yamaha-corporation': '#7a3fc0',
  'denon': '#3f7fbf', 'sennheiser': '#0099d6', 'raspberry-pi': '#c51a4a', 'microsoft': '#00a4ef',
  'microsoft-windows': '#0078d4', 'asus': '#1f8fd6', 'dell': '#007db8', 'alienware': '#7a4be0', 'hp': '#0096d6',
  'acer': '#83b81a', 'razer': '#44d62c', 'framework': '#e8703a', 'corsair': '#e5c100', 'nzxt': '#8b3dff',
  'ubuntu': '#e95420', 'canon': '#bf1920', 'nikon': '#ffe100', 'fujifilm': '#fb0020', 'gopro': '#00adef',
  'philips-hue': '#1e88e5', 'elgato': '#3d5afe', 'ubiquiti': '#0559c9', 'analogue': '#a8adb5',
  'commodore': '#3f5fb8',
  // By brand, where there is no logo
  'Nex': '#ff5a3c', 'AYANEO': '#e0a030', 'GPD': '#d8453c', 'Retroid': '#e0523c', 'AYN': '#5a7fe0',
  'Anbernic': '#d05030', 'Retro Games': '#c08a5a', 'SNK / Plaion': '#d8232a', 'SNK': '#d8232a',
  'Konami': '#e4002b', 'Blaze': '#e8402c', 'Playmaji': '#d83a5a', 'TiVo': '#e0402c', 'Comcast': '#6138f5',
  'Rogers': '#da291c', 'Xumo': '#00b5ad', 'Charter': '#0099d8', 'Cox': '#00aaf4', 'DIRECTV': '#00a6d6',
  'DISH': '#ec1c24', 'Optimum': '#f26a21', 'Bell': '#0f7ad8', 'Telus': '#66cc00', 'Videotron': '#ffd200',
  'Humax': '#d8203c', 'Freesat': '#7a4fc0', 'Free': '#cd1e25', 'Bouygues': '#00a0c8', 'SFR': '#e2001a',
  'Canal+': '#a8adb5', '1&1': '#2060c0', 'TIM': '#1f5fd0', 'KPN': '#00b050', 'A1': '#da291c',
  'Fetch TV': '#e6408c', 'Sky NZ': '#0072c9', 'Tata Play': '#d6006c', 'Dish TV': '#f58220', 'Astro': '#e6007e',
  'MultiChoice': '#0095da', 'Marantz': '#c9a96a', 'Onkyo': '#8f98a3', 'Pioneer': '#c8102e',
  'Kaleidescape': '#3f7fbf', 'Vizio': '#f05a28', 'Hisense': '#00a69c', 'TCL': '#e60012',
  'Polk Audio': '#c8102e', 'Klipsch': '#c98a4a', 'KEF': '#c08a6a', 'Devialet': '#b8a078',
  'Gigabyte': '#ff6400', 'Beelink': '#3f8fd0', 'HDFury': '#d83030',
};

export const categoryAccents = {
  'consoles': '#5b7cfa', 'handhelds': '#5b7cfa', 'streaming': '#23a6a0', 'tv-boxes': '#3f8fd0',
  'discs': '#7d8fb3', 'sound': '#c08a5a', 'receivers': '#b0925a', 'computers': '#4f9bd9',
  'phones': '#5aa86a', 'cameras': '#c9a13a', 'retro': '#d0704a', 'adapters': '#8a93a3', 'other': '#8a93a3',
};

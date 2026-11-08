const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const configPath = path.join(__dirname, '../config.json');

const main = () => {
  const backendBaseUrl = (process.env.BACKEND_URL || process.env.TEMPORIA_BACKEND_URL || 'http://localhost:5000').trim().replace(/\/+$/, '');
  const backendUrl = new URL(backendBaseUrl);
  if (!['http:', 'https:'].includes(backendUrl.protocol)) {
    throw new Error('BACKEND_URL must start with http:// or https://');
  }

  const config = {
    serverRuntimeConfig: {
      backend: {
        csrfKey: crypto.randomBytes(64).toString('base64'),
      },
    },
    publicRuntimeConfig: {
      backend: {
        proxyEnabled: true,
        flags: {
          myAccountPage2016Enabled: true,
          catalogGenreFilterSupported: false,
          catalogPageLimit: 28,
          catalogSaleCountVisibleFromDetailsEndpoint: false,
          catalogDetailsPageResellerLimit: 10,
          avatarPageInventoryLimit: 10,
          friendsPageLimit: 25,
          settingsPageThemeSelectorEnabled: true,
          tradeWindowInventoryCollectibleLimit: 10,
          moneyPagePromotionTabVisible: false,
          gameGenreFilterMethod: 'keyword',
          gameGenreFilterSupported: true,
          avatarPageOutfitCreatedAtAvailable: false,
          catalogDetailsPageOwnersTabEnabled: false,
          requireLoginThroughCookie: false,
        },
        baseUrl: backendBaseUrl,
        apiFormat: backendBaseUrl + '/apisite/{0}{1}',
      },
    },
  };

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  console.log('Frontend config generated. Backend URL:', backendBaseUrl);
};

main();

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

function loadPage(filePath, app, wx) {
  let definition = null;
  global.getApp = () => app;
  global.Page = (pageDefinition) => { definition = pageDefinition; };
  global.wx = wx;
  delete require.cache[require.resolve(filePath)];
  require(filePath);
  return definition;
}

function createInstance(definition) {
  const instance = { ...definition, data: JSON.parse(JSON.stringify(definition.data || {})) };
  instance.setData = (patch) => {
    Object.entries(patch).forEach(([key, value]) => {
      const pathParts = key.split('.');
      let target = instance.data;
      while (pathParts.length > 1) {
        const part = pathParts.shift();
        target[part] = target[part] || {};
        target = target[part];
      }
      target[pathParts[0]] = value;
    });
  };
  return instance;
}

const root = path.join(__dirname, '..');
const controlledViewerPath = path.join(root, 'miniprogram', 'pages', 'controlled-viewer', 'index.js');
const importPath = path.join(root, 'miniprogram', 'pages', 'import', 'index.js');
const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'miniprogram', 'app.json'), 'utf8'));
assert.ok(appConfig.pages.includes('pages/controlled-viewer/index'), 'Controlled viewer must be registered as a page.');
const app = { globalData: { localCheck: null } };
const calls = { chooseImage: [], navigateTo: [], navigateBack: 0, reLaunch: [], toast: [] };
const wx = {
  showToast: (input) => calls.toast.push(input),
  navigateTo: (input) => calls.navigateTo.push(input),
  navigateBack: () => { calls.navigateBack += 1; },
  reLaunch: (input) => calls.reLaunch.push(input),
  showModal: (input) => input.success({ confirm: true }),
  chooseImage: (input) => {
    calls.chooseImage.push(input);
    input.success({ tempFilePaths: ['/fictional/local-image.png'] });
  }
};

const importPage = createInstance(loadPage(importPath, app, wx));
importPage.startControlledCheck();
assert.deepStrictEqual(app.globalData.localCheck, { localPath: '/fictional/local-image.png' }, 'Controlled flow only keeps a temporary local path in memory.');
assert.deepStrictEqual(calls.chooseImage[0].sourceType, ['album'], 'Controlled flow opens only the system album.');
assert.deepStrictEqual(calls.chooseImage[0].sizeType, ['compressed'], 'Controlled flow requests a display-size image only.');
assert.deepStrictEqual(calls.navigateTo, [{ url: '/pages/controlled-viewer/index' }], 'Controlled flow opens its separate viewer.');
assert.strictEqual(typeof app.addRecord, 'undefined', 'Controlled flow cannot create a record.');

const viewerPage = createInstance(loadPage(controlledViewerPath, app, wx));
viewerPage.onLoad();
assert.strictEqual(viewerPage.data.localPath, '/fictional/local-image.png', 'Viewer receives only the local path.');
assert.deepStrictEqual(Object.keys(viewerPage.data).sort(), ['isDemo', 'localPath'], 'Viewer state must not contain metadata or labels.');
viewerPage.finishCheck();
assert.strictEqual(app.globalData.localCheck, null, 'Finishing clears the in-memory reference.');

app.globalData.localCheck = { localPath: '/fictional/second-image.png' };
viewerPage.onUnload();
assert.strictEqual(app.globalData.localCheck, null, 'Leaving the page also clears the in-memory reference.');

const demoViewerPage = createInstance(loadPage(controlledViewerPath, app, wx));
demoViewerPage.onLoad({ mode: 'demo' });
assert.strictEqual(demoViewerPage.data.isDemo, true, 'Navigator demo mode opens without media selection or a dialog.');
assert.strictEqual(demoViewerPage.data.localPath, '', 'Navigator demo mode does not create a local image reference.');

const emptyViewerPage = createInstance(loadPage(controlledViewerPath, app, wx));
const originalSetTimeout = global.setTimeout;
global.setTimeout = (callback) => callback();
emptyViewerPage.onLoad({});
global.setTimeout = originalSetTimeout;
assert.deepStrictEqual(calls.reLaunch, [{ url: '/pages/home/index' }], 'A stale viewer launch must return to the home page instead of leaving a blank screen.');

const source = fs.readFileSync(controlledViewerPath, 'utf8');
assert.strictEqual(source.includes('app.addRecord'), false, 'Controlled viewer must not save a record.');
assert.strictEqual(source.includes('wx.request'), false, 'Controlled viewer must not make network requests.');
assert.strictEqual(source.includes('metadata'), false, 'Controlled viewer must not create metadata.');

console.log('S0 controlled original viewer: 16 checks passed.');

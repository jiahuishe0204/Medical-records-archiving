'use strict';

// S1 local acceptance checks. Every label and path below is fictional.
// The test never opens a network connection or reads external medical material.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp() {
  let definition = null;
  global.App = (appDefinition) => { definition = appDefinition; };
  const filePath = path.join(root, 'miniprogram', 'app.js');
  delete require.cache[require.resolve(filePath)];
  require(filePath);
  return { ...definition, globalData: clone(definition.globalData) };
}

function loadPage(relativePath, app, wx) {
  let definition = null;
  global.getApp = () => app;
  global.Page = (pageDefinition) => { definition = pageDefinition; };
  global.wx = wx;
  const filePath = path.join(root, 'miniprogram', 'pages', relativePath, 'index.js');
  delete require.cache[require.resolve(filePath)];
  require(filePath);
  return definition;
}

function createInstance(definition) {
  const instance = { ...definition, data: clone(definition.data || {}) };
  instance.setData = (patch) => {
    Object.entries(patch).forEach(([key, value]) => {
      const parts = key.split('.');
      let target = instance.data;
      while (parts.length > 1) {
        const part = parts.shift();
        target[part] = target[part] || {};
        target = target[part];
      }
      target[parts[0]] = value;
    });
  };
  return instance;
}

function makeWx(overrides = {}) {
  const calls = {
    modal: [], toast: [], navigateTo: [], navigateBack: 0,
    redirectTo: [], pageScrollTo: [], openDocument: []
  };
  const wx = {
    showModal: (input) => {
      calls.modal.push(input);
      if (input.success) input.success({ confirm: true });
    },
    showToast: (input) => calls.toast.push(input),
    navigateTo: (input) => calls.navigateTo.push(input),
    navigateBack: () => { calls.navigateBack += 1; },
    redirectTo: (input) => calls.redirectTo.push(input),
    pageScrollTo: (input) => calls.pageScrollTo.push(input),
    openDocument: (input) => calls.openDocument.push(input),
    ...overrides
  };
  return { wx, calls };
}

function withImmediateTimers(action) {
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (callback) => callback();
  try {
    action();
  } finally {
    global.setTimeout = originalSetTimeout;
  }
}

function fictionalRecord(id, date, tagName = '虚构症状甲') {
  return {
    id,
    title: `虚构资料-${id}`,
    date,
    dateContext: '报告出具日期',
    hospital: '虚构机构甲 · 虚构科室',
    type: '虚构资料类型',
    status: '已整理',
    source: '模拟识别（虚构演示）',
    tags: [{ name: tagName, category: '症状', source: '模拟识别（虚构演示）', locator: '第 1 页' }],
    localPath: `/fictional/${id}.png`,
    localPaths: [`/fictional/${id}-1.png`, `/fictional/${id}-2.png`],
    pageCount: 2,
    originalMetadata: { date, hospital: '虚构机构甲 · 虚构科室', type: '虚构资料类型' },
    metadataSources: {
      date: { source: '模拟识别（虚构演示）', locator: '第 1 页' },
      hospital: { source: '模拟识别（虚构演示）', locator: '第 1 页' },
      type: { source: '模拟识别（虚构演示）', locator: '第 1 页' }
    },
    originalMetadataSources: {
      date: { source: '模拟识别（虚构演示）', locator: '第 1 页' },
      hospital: { source: '模拟识别（虚构演示）', locator: '第 1 页' },
      type: { source: '模拟识别（虚构演示）', locator: '第 1 页' }
    },
    userSupplement: {}
  };
}

// AC-01: a new installation is empty and goes straight to intake.
const app = loadApp();
assert.deepStrictEqual(app.globalData.records, [], 'AC-01: new installation must not preload records.');
{
  const { wx, calls } = makeWx();
  const home = createInstance(loadPage('home', app, wx));
  home.onShow();
  home.goImport();
  assert.deepStrictEqual(calls.navigateTo, [{ url: '/pages/import/index' }], 'AC-01: main action opens intake directly.');
}

// AC-02 and M03: explicit album selection keeps page order in one local draft.
{
  const { wx, calls } = makeWx({
    chooseMedia: (input) => input.success({
      tempFiles: [
        { tempFilePath: '/fictional/page-1.png' },
        { tempFilePath: '/fictional/page-2.png' }
      ]
    })
  });
  const intake = createInstance(loadPage('import', app, wx));
  intake.chooseFromAlbum();
  assert.deepStrictEqual(app.globalData.draft.localPaths, ['/fictional/page-1.png', '/fictional/page-2.png'], 'M03: page order is retained.');
  assert.strictEqual(app.globalData.draft.pageCount, 2, 'M03: pages form one record draft.');
  assert.strictEqual(calls.navigateTo[0].url, '/pages/save/index', 'AC-02: selection proceeds to save.');
}

// Camera, album, chat image and chat PDF entry points remain distinct.
{
  let messagePickerOptions = null;
  const { wx } = makeWx({
    chooseMessageFile: (input) => {
      messagePickerOptions = input;
      input.success({ tempFiles: [{ name: 'fictional-chat-image.png', path: '/fictional/chat-image.png' }] });
    }
  });
  const intake = createInstance(loadPage('import', app, wx));
  assert.strictEqual(intake.isSupportedImage({ name: 'fictional-report.PNG' }), true, 'Image file is accepted.');
  assert.strictEqual(intake.isSupportedImage({ name: 'fictional-report.pdf' }), false, 'Unsupported file is rejected before save.');
  intake.chooseFromChatImage();
  assert.strictEqual(messagePickerOptions.type, 'image', 'R02: WeChat conversation picker requests images instead of generic files.');
  assert.deepStrictEqual(app.globalData.draft.localPaths, ['/fictional/chat-image.png'], 'R02: a fictional chat image can enter the local draft.');
}

{
  let messagePickerOptions = null;
  const { wx } = makeWx({
    chooseMessageFile: (input) => {
      messagePickerOptions = input;
      input.success({ tempFiles: [{ name: 'fictional-report.pdf', path: '/fictional/report.pdf' }] });
    }
  });
  const intake = createInstance(loadPage('import', app, wx));
  assert.strictEqual(intake.isSupportedDocument({ name: 'fictional-report.pdf' }), true, 'PDF is accepted.');
  assert.strictEqual(intake.isSupportedDocument({ name: 'fictional-report.docx' }), false, 'Unsupported document is rejected.');
  intake.chooseFromChatPdf();
  assert.strictEqual(messagePickerOptions.type, 'file', 'R02b: PDF uses the WeChat file picker.');
  assert.deepStrictEqual(messagePickerOptions.extension, ['pdf'], 'R02b: file picker is limited to PDF.');
  assert.strictEqual(app.globalData.draft.assetKind, 'pdf', 'R02b: draft records PDF kind.');
  assert.strictEqual(app.globalData.draft.documentPath, '/fictional/report.pdf', 'R02b: only the local PDF path enters the draft.');
}

// R02b: a fictional PDF is saved as an original and opens locally without a share menu.
app.globalData.records = [];
app.globalData.draft = {
  title: '虚构 PDF 资料', localPath: '', localPaths: [], documentPath: '/fictional/report.pdf',
  assetKind: 'pdf', pageCount: 0, scenario: 'complete'
};
{
  const { wx } = makeWx();
  const save = createInstance(loadPage('save', app, wx));
  save.onLoad();
  withImmediateTimers(() => save.saveDirect());
  const pdfRecord = app.globalData.records[0];
  assert.strictEqual(pdfRecord.assetKind, 'pdf', 'R02b: saved record keeps PDF kind.');
  assert.strictEqual(pdfRecord.documentPath, '/fictional/report.pdf', 'R02b: saved record keeps the local PDF path.');

  const { wx: viewerWx, calls } = makeWx();
  const viewer = createInstance(loadPage('viewer', app, viewerWx));
  viewer.onLoad({ id: pdfRecord.id });
  viewer.openOriginalDocument();
  assert.strictEqual(calls.openDocument[0].fileType, 'pdf', 'R02b: viewer opens the original as PDF.');
  assert.strictEqual(calls.openDocument[0].showMenu, false, 'R02b: PDF viewer share menu remains disabled.');
}

// AC-02: complete simulated recognition saves source-labelled fictional metadata.
app.globalData.records = [];
app.globalData.draft = {
  title: '虚构两页资料', localPath: '/fictional/page-1.png',
  localPaths: ['/fictional/page-1.png', '/fictional/page-2.png'], pageCount: 2, scenario: 'complete'
};
{
  const { wx } = makeWx();
  const save = createInstance(loadPage('save', app, wx));
  save.onLoad();
  withImmediateTimers(() => save.saveDirect());
  assert.strictEqual(app.globalData.records.length, 1, 'AC-02: one record is saved.');
  save.saveDirect();
  assert.strictEqual(app.globalData.records.length, 1, 'M11: repeated save taps do not duplicate the record.');
  assert.strictEqual(app.globalData.records[0].status, '已整理', 'AC-02: complete fictional result is organized.');
  assert.strictEqual(app.globalData.records[0].tags[0].source, '模拟识别（虚构演示）', 'AC-02: tag source remains explicit.');
  assert.strictEqual(app.globalData.records[0].pageCount, 2, 'M03: grouped pages remain one record.');
}

// M03: cancelling the multi-page grouping question does not create a draft.
{
  app.globalData.draft = null;
  let modalIndex = 0;
  const { wx } = makeWx({
    showModal: (input) => {
      modalIndex += 1;
      input.success({ confirm: modalIndex === 1 });
    },
    chooseMedia: (input) => input.success({
      tempFiles: [
        { tempFilePath: '/fictional/group-a.png' },
        { tempFilePath: '/fictional/group-b.png' }
      ]
    })
  });
  const intake = createInstance(loadPage('import', app, wx));
  intake.chooseFromAlbum();
  assert.strictEqual(app.globalData.draft, null, 'M03: cancelling a multi-page group creates no draft.');
  assert.ok(intake.data.importHint.includes('未合并'), 'M03: cancellation explains how to retry safely.');
}

// M10: backing out of the save page clears the in-memory draft reference.
{
  app.globalData.draft = { title: '虚构临时草稿', localPath: '/fictional/draft.png', localPaths: ['/fictional/draft.png'], pageCount: 1, scenario: 'complete' };
  const { wx } = makeWx();
  const save = createInstance(loadPage('save', app, wx));
  save.onLoad();
  save.onUnload();
  assert.strictEqual(app.globalData.draft, null, 'M10: leaving save clears the draft reference.');
}

// AC-03 and AC-05: incomplete/unrecognized input asks first and may save without guessing.
for (const scenario of ['incomplete', 'unrecognized']) {
  app.globalData.records = [];
  app.globalData.draft = { title: '虚构待整理资料', localPath: '', localPaths: [], pageCount: 1, scenario };
  const { wx } = makeWx();
  const save = createInstance(loadPage('save', app, wx));
  save.onLoad();
  assert.strictEqual(save.data.showPrompt, true, `AC-03/05: ${scenario} asks whether to organize.`);
  withImmediateTimers(() => save.saveDirect());
  assert.strictEqual(app.globalData.records[0].status, '待整理', `AC-03/05: ${scenario} can save as pending.`);
  assert.deepStrictEqual(app.globalData.records[0].tags, [], `AC-05: ${scenario} must not guess a disease label.`);
}

// AC-04: partial user supplement remains clearly sourced and still pending.
app.globalData.records = [];
app.globalData.draft = { title: '虚构缺项资料', localPath: '', localPaths: [], pageCount: 1, scenario: 'incomplete' };
{
  const { wx } = makeWx();
  const save = createInstance(loadPage('save', app, wx));
  save.onLoad();
  save.beginOrganize();
  save.setData({ 'organizer.hospital': '虚构机构乙' });
  withImmediateTimers(() => save.saveWithOrganizer());
  const record = app.globalData.records[0];
  assert.strictEqual(record.hospital, '虚构机构乙', 'AC-04: known institution is saved.');
  assert.strictEqual(record.metadataSources.hospital.source, '用户补充', 'AC-04: supplement source is explicit.');
  assert.strictEqual(record.date, '日期待补充', 'AC-04: unknown date remains pending.');
  assert.strictEqual(record.status, '待整理', 'AC-04: a partial supplement is not falsely marked complete.');
}

// AC-06, AC-07 and AC-13: timeline sorts known dates, keeps unknown dates last and targets the current node.
app.globalData.records = [
  fictionalRecord('later', '2026-03-20'),
  fictionalRecord('unknown', '日期待补充'),
  fictionalRecord('earlier', '2026-03-01')
];
{
  const { wx } = makeWx();
  const timeline = createInstance(loadPage('timeline', app, wx));
  timeline.onShow();
  assert.deepStrictEqual(timeline.data.records.map((record) => record.id), ['later', 'earlier', 'unknown'], 'AC-06/07: known dates sort and unknown date remains separate.');
  timeline.selectRecord({ currentTarget: { dataset: { id: 'earlier' } } });
  assert.strictEqual(timeline.data.scrollIntoView, 'record-earlier', 'AC-13: selected node becomes the scroll target.');
  timeline.createSelectorQuery = () => {
    const query = {
      select: () => query,
      selectAll: () => query,
      boundingClientRect: () => query,
      exec: (callback) => callback([
        { top: 0, height: 400 },
        [
          { id: 'record-later', top: 0, height: 80 },
          { id: 'record-earlier', top: 145, height: 90 },
          { id: 'record-unknown', top: 320, height: 80 }
        ]
      ])
    };
    return query;
  };
  timeline.setData({ currentId: 'later', scrollIntoView: 'record-later' });
  withImmediateTimers(() => timeline.onTimelineScroll());
  assert.strictEqual(timeline.data.currentId, 'earlier', 'R05b: scrolling activates the node nearest the viewport center.');
  assert.strictEqual(timeline.data.scrollIntoView, '', 'R05b: manual scrolling is not forced back by programmatic positioning.');
}

// AC-08: users can inspect a tag source, then explicitly remove only that tag.
app.globalData.records = [fictionalRecord('viewer', '2026-03-10')];
{
  const { wx, calls } = makeWx();
  const viewer = createInstance(loadPage('viewer', app, wx));
  viewer.onLoad({ id: 'viewer' });
  viewer.viewTagSource({ currentTarget: { dataset: { index: 0 } } });
  assert.deepStrictEqual(calls.pageScrollTo, [{ selector: '#original-asset', duration: 160 }], 'AC-08: source action returns to the original area.');
  viewer.confirmRemoveTag({ currentTarget: { dataset: { index: 0 } } });
  assert.deepStrictEqual(app.getRecord('viewer').tags, [], 'AC-08: removing a tag keeps the record but removes the filter label.');
}

// M05: clearing a metadata field is explicit and reversible without rewriting the original value.
app.globalData.records = [fictionalRecord('editable', '2026-03-11')];
{
  const { wx } = makeWx();
  const viewer = createInstance(loadPage('viewer', app, wx));
  viewer.onLoad({ id: 'editable' });
  viewer.openEditor();
  viewer.setData({ 'editForm.date': '' });
  viewer.saveEdit();
  assert.strictEqual(app.getRecord('editable').date, '日期待补充', 'M05: user can clear a metadata field.');
  assert.strictEqual(app.getRecord('editable').metadataSources.date.source, '用户补充（已清空）', 'M05: clearing is source-labelled.');
  viewer.restoreField({ currentTarget: { dataset: { field: 'date' } } });
  assert.strictEqual(app.getRecord('editable').date, '2026-03-11', 'M05: original metadata can be restored.');
}

// AC-09 and AC-10: only explicitly selected records enter the chronological directory and local presentation.
app.globalData.records = [
  fictionalRecord('second', '2026-03-12'),
  fictionalRecord('first', '2026-03-01'),
  fictionalRecord('not-selected', '2026-03-05')
];
{
  app.globalData.materialSelection = [];
  const { wx, calls } = makeWx();
  const materials = createInstance(loadPage('materials', app, wx));
  materials.onShow();
  materials.toggleRecord({ currentTarget: { dataset: { id: 'first' } } });
  materials.toggleRecord({ currentTarget: { dataset: { id: 'second' } } });
  assert.strictEqual(materials.data.records.find((record) => record.id === 'first').isSelected, true, 'R07b: selected card receives a boolean visual state.');
  assert.strictEqual(materials.data.records.find((record) => record.id === 'not-selected').isSelected, false, 'R07b: unselected card remains visually inactive.');
  materials.createDirectory();
  assert.deepStrictEqual(app.globalData.materialSelection, ['first', 'second'], 'R07b: card taps store only explicit selections.');
  assert.deepStrictEqual(calls.navigateTo, [{ url: '/pages/material-directory/index' }], 'R07b: generating opens an independent directory page.');

  const directory = createInstance(loadPage('material-directory', app, wx));
  directory.onShow();
  assert.deepStrictEqual(directory.data.directoryRecords.map((record) => record.id), ['first', 'second'], 'AC-09: directory contains only selected records in date order.');
  directory.startPresentation({ currentTarget: { dataset: { id: 'first' } } });
  assert.strictEqual(directory.data.currentPresentation.id, 'first', 'AC-10: local presentation starts with the requested original.');
  directory.movePresentation({ currentTarget: { dataset: { offset: '1' } } });
  assert.strictEqual(directory.data.currentPresentation.id, 'second', 'AC-10: next original is available.');
  directory.exitPresentation();
  assert.strictEqual(directory.data.currentPresentation, null, 'AC-10: presentation exits without creating a link or copy.');
  materials.onShow();
  assert.deepStrictEqual(materials.data.selectedIds, ['first', 'second'], 'AC-09: returning from a record keeps valid directory selections.');
}

// AC-11: a cancelled/failed selection creates no record and exposes a recoverable message.
{
  app.globalData.records = [];
  app.globalData.draft = null;
  const { wx } = makeWx({ chooseMedia: (input) => input.fail({ errMsg: 'fictional-cancel' }) });
  const intake = createInstance(loadPage('import', app, wx));
  intake.chooseFromCamera();
  assert.strictEqual(app.globalData.draft, null, 'AC-11: failed intake does not create a draft.');
  assert.ok(intake.data.importHint.includes('改用其他入口'), 'AC-11: failed intake offers a recovery path.');
}

// AC-14: deletion removes only the current record.
app.globalData.records = [fictionalRecord('delete-me', '2026-03-10'), fictionalRecord('keep-me', '2026-03-09')];
{
  const { wx } = makeWx();
  const viewer = createInstance(loadPage('viewer', app, wx));
  viewer.onLoad({ id: 'delete-me' });
  withImmediateTimers(() => viewer.confirmDelete());
  assert.deepStrictEqual(app.globalData.records.map((record) => record.id), ['keep-me'], 'AC-14: only the confirmed record is removed.');
}

// AC-12, M10 and M12: source-level privacy, palette and no-medical-output regression.
const miniprogramRoot = path.join(root, 'miniprogram');
const sourceFiles = [];
function collectFiles(directory) {
  fs.readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) collectFiles(target);
    else sourceFiles.push(target);
  });
}
collectFiles(miniprogramRoot);
const textSources = sourceFiles
  .filter((filePath) => /\.(js|json|wxml|wxss)$/.test(filePath))
  .map((filePath) => fs.readFileSync(filePath, 'utf8'))
  .join('\n');
[
  'wx.request', 'wx.uploadFile', 'wx.downloadFile', 'wx.connectSocket', 'wx.sendSocketMessage',
  'wx.cloud', 'wx.login', 'wx.setStorage', 'wx.setStorageSync', 'wx.getStorage', 'wx.getStorageSync',
  'fetch(', 'XMLHttpRequest', 'WebSocket(', 'console.'
].forEach((forbidden) => {
  assert.strictEqual(textSources.includes(forbidden), false, `AC-12: source must not include ${forbidden}.`);
});
['诊断为', '治疗建议', '用药建议', '风险等级', '异常结论'].forEach((forbiddenOutput) => {
  assert.strictEqual(textSources.includes(forbiddenOutput), false, `M12: interface must not generate ${forbiddenOutput}.`);
});

const allowedColors = new Set(['#FAF6EE', '#365A32', '#53714E', '#BFC7B6', '#E6E6DB', '#F0EEE5']);
sourceFiles.filter((filePath) => filePath.endsWith('.wxss')).forEach((filePath) => {
  const source = fs.readFileSync(filePath, 'utf8');
  const colors = source.match(/#[0-9A-Fa-f]{6}/g) || [];
  colors.forEach((color) => assert.ok(allowedColors.has(color.toUpperCase()), `F09: off-palette color ${color} in ${path.basename(filePath)}.`));
  const durations = [...source.matchAll(/(\d+)ms/g)].map((match) => Number(match[1]));
  durations.forEach((duration) => assert.ok(duration <= 200, `AC-13: animation duration ${duration}ms is too long.`));
});

const materialsMarkup = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'materials', 'index.wxml'), 'utf8');
const materialsStyle = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'materials', 'index.wxss'), 'utf8');
const directoryMarkup = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'material-directory', 'index.wxml'), 'utf8');
assert.ok(materialsMarkup.includes('selection-card') && materialsMarkup.includes('bindtap="toggleRecord"'), 'R07b: the whole card is the selection target.');
assert.ok(materialsMarkup.includes('item.isSelected'), 'R07b: WXML reads a precomputed boolean selection state.');
assert.strictEqual(materialsMarkup.includes('indexOf('), false, 'R07b: WXML does not depend on unsupported array method expressions.');
assert.ok(materialsStyle.includes('.selection-card.is-selected'), 'R07b: selected card has an explicit visual state.');
assert.ok(materialsMarkup.indexOf('directory-action-bar') < materialsMarkup.indexOf('wx:for="{{records}}"'), 'R07b: directory action appears above the record list.');
assert.ok(directoryMarkup.includes('presentation-overlay'), 'AC-10: independent directory page contains local presentation.');
assert.strictEqual(/open-type=["']share["']/.test(directoryMarkup), false, 'AC-10: presentation does not expose a share action.');

const timelineMarkup = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'timeline', 'index.wxml'), 'utf8');
const timelineStyle = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'timeline', 'index.wxss'), 'utf8');
assert.ok(timelineMarkup.includes('bindscroll="onTimelineScroll"'), 'R05b: timeline observes manual scrolling.');
assert.strictEqual(/\.timeline-item\.is-current\s*\{[^}]*transform:/s.test(timelineStyle), false, 'R05b: current row must not shift the timeline axis.');
assert.ok(/\.timeline-item\.is-current \.timeline-card\s*\{[^}]*transform:/s.test(timelineStyle), 'R05b: only the content card moves for wheel feedback.');

// UX-P01: progressive privacy disclosure keeps developer diagnostics out of the normal user path.
const homeMarkup = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'home', 'index.wxml'), 'utf8');
const privacyMarkup = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'privacy', 'index.wxml'), 'utf8');
const privacyScript = fs.readFileSync(path.join(miniprogramRoot, 'pages', 'privacy', 'index.js'), 'utf8');
const appManifest = JSON.parse(fs.readFileSync(path.join(miniprogramRoot, 'app.json'), 'utf8'));
assert.ok(homeMarkup.includes('不上传资料，只在本次使用中临时处理'), 'UX-P01: home shows one short current-version privacy boundary.');
['不上传', '只在本次使用', '关闭或重启后可能消失', '不作医疗判断', '标签只用于查找，不代表诊断', '暂不能保存真实病历'].forEach((requiredText) => {
  assert.ok(privacyMarkup.includes(requiredText), `UX-P01: privacy page must include ${requiredText}.`);
});
['Worker', 'KDF', 'scrypt', '密钥派生', '校准'].forEach((developerTerm) => {
  assert.strictEqual(privacyMarkup.includes(developerTerm), false, `UX-P01: user privacy page must not expose ${developerTerm}.`);
});
['openVaultLab', 'openVaultPrototype', '/pages/vault-lab', '/pages/vault-prototype'].forEach((developerEntry) => {
  assert.strictEqual(`${privacyMarkup}\n${privacyScript}`.includes(developerEntry), false, `UX-P01: normal privacy path must not expose ${developerEntry}.`);
});
assert.strictEqual(privacyScript.trim(), 'Page({})', 'UX-P01: privacy information page must not retain hidden navigation handlers.');
assert.strictEqual((privacyMarkup.match(/class="privacy-row with-divider"/g) || []).length, 2, 'UX-P01: only the second and third privacy rows have separators.');
assert.ok(privacyMarkup.indexOf('class="privacy-row"') < privacyMarkup.indexOf('class="privacy-row with-divider"'), 'UX-P01: the first privacy row has no top divider.');
const normalUserPageSources = ['home', 'import', 'controlled-viewer', 'save', 'timeline', 'viewer', 'materials', 'material-directory', 'privacy']
  .flatMap((pageName) => ['index.js', 'index.wxml'].map((fileName) => path.join(miniprogramRoot, 'pages', pageName, fileName)))
  .map((filePath) => fs.readFileSync(filePath, 'utf8'))
  .join('\n');
['/pages/vault-lab', '/pages/vault-prototype'].forEach((developerPath) => {
  assert.strictEqual(normalUserPageSources.includes(developerPath), false, `UX-P01: no normal user page may navigate to ${developerPath}.`);
});
assert.ok(appManifest.pages.includes('pages/vault-lab/index'), 'UX-P01: developer lab remains registered for directed testing.');
assert.ok(appManifest.pages.includes('pages/vault-prototype/index'), 'UX-P01: non-persistent prototype remains registered for directed testing.');

console.log('S1 MVP acceptance: AC-01 through AC-14 automated evidence passed; documented WeChat manual regression passed.');

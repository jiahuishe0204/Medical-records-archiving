const demoRecords = [
  {
    id: 'demo-001',
    title: '虚构影像报告示例',
    date: '2026-03-15',
    dateContext: '报告出具日期',
    hospital: '某市第一医院 · 影像科',
    type: '影像报告',
    status: '已整理',
    source: '模拟识别（虚构演示）',
    tags: [{ name: '反复头痛', category: '症状', source: '模拟识别（虚构演示）', locator: '演示定位待实现' }],
    localPath: '',
    originalMetadata: {
      date: '2026-03-15',
      hospital: '某市第一医院 · 影像科',
      type: '影像报告'
    },
    metadataSources: {
      date: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' },
      hospital: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' },
      type: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' }
    },
    originalMetadataSources: {
      date: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' },
      hospital: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' },
      type: { source: '模拟识别（虚构演示）', locator: '演示定位待实现' }
    },
    userSupplement: {}
  },
  {
    id: 'demo-002',
    title: '虚构门诊病历示例',
    date: '2026-03-12',
    dateContext: '就诊日期',
    hospital: '某市第一医院 · 神经内科',
    type: '门诊病历',
    status: '已整理',
    source: '模拟原件提取（虚构演示）',
    tags: [{ name: '反复头痛', category: '症状', source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' }],
    localPath: '',
    originalMetadata: {
      date: '2026-03-12',
      hospital: '某市第一医院 · 神经内科',
      type: '门诊病历'
    },
    metadataSources: {
      date: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' },
      hospital: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' },
      type: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' }
    },
    originalMetadataSources: {
      date: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' },
      hospital: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' },
      type: { source: '模拟原件提取（虚构演示）', locator: '演示定位待实现' }
    },
    userSupplement: {}
  }
]

App({
  globalData: {
    records: demoRecords,
    draft: null,
    localCheck: null
  },

  addRecord(record) {
    this.globalData.records = [record, ...this.globalData.records]
  },

  getRecord(id) {
    return this.globalData.records.find((record) => record.id === id)
  },

  removeRecord(id) {
    this.globalData.records = this.globalData.records.filter((record) => record.id !== id)
  },

  updateRecord(id, patch) {
    this.globalData.records = this.globalData.records.map((record) => (
      record.id === id ? { ...record, ...patch } : record
    ))
    return this.getRecord(id)
  }
})

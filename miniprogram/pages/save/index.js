const app = getApp()

Page({
  data: {
    draft: null,
    isIncomplete: false,
    isSaving: false,
    showPrompt: false,
    showOrganizer: false,
    organizer: {
      date: '',
      hospital: '',
      type: '',
      tag: ''
    }
  },

  onLoad() {
    const draft = app.globalData.draft || {
      title: '虚构影像报告示例',
      localPath: '',
      localPaths: [],
      pageCount: 1,
      assetKind: 'image',
      documentPath: '',
      scenario: 'complete'
    }
    const isIncomplete = draft.scenario !== 'complete'
    this.setData({ draft, isIncomplete, showPrompt: isIncomplete })
  },

  beginOrganize() {
    this.setData({ showPrompt: false, showOrganizer: true })
  },

  saveDirect() {
    this.persistRecord(false)
  },

  inputField(event) {
    const field = event.currentTarget.dataset.field
    this.setData({ [`organizer.${field}`]: event.detail.value })
  },

  saveWithOrganizer() {
    this.persistRecord(true)
  },

  persistRecord(useOrganizer) {
    if (this.data.isSaving) {
      return
    }
    this.setData({ isSaving: true })
    const { draft, isIncomplete, organizer } = this.data
    const isComplete = !isIncomplete
    const date = isComplete ? '2026-03-15' : (useOrganizer && organizer.date ? organizer.date : '日期待补充')
    const hospital = isComplete ? '某市第一医院 · 影像科' : (useOrganizer && organizer.hospital ? organizer.hospital : '机构待补充')
    const type = isComplete ? '影像报告' : (useOrganizer && organizer.type ? organizer.type : '资料类型待补充')
    const tags = isComplete
      ? [{ name: '反复头痛', category: '症状', source: '模拟识别（虚构演示）', locator: '第 1 页（虚构演示）' }]
      : (useOrganizer && organizer.tag ? [{ name: organizer.tag, category: '用户自定义分类', source: '用户补充', locator: '用户填写' }] : [])
    const fieldSource = (hasValue) => (
      isComplete
        ? { source: '模拟识别（虚构演示）', locator: '第 1 页（虚构演示）' }
        : (useOrganizer && hasValue ? { source: '用户补充', locator: '用户填写' } : { source: '待整理', locator: '无' })
    )

    const stillMissing = !date || date === '日期待补充'
      || !hospital || hospital === '机构待补充'
      || !type || type === '资料类型待补充'
      || !tags.length
    const localPaths = Array.isArray(draft.localPaths) && draft.localPaths.length
      ? draft.localPaths
      : (draft.localPath ? [draft.localPath] : [])
    const assetKind = draft.assetKind === 'pdf' ? 'pdf' : 'image'
    const record = {
      id: `local-${Date.now()}`,
      title: draft.title,
      date,
      dateContext: isComplete ? '报告出具日期' : '资料日期性质待补充',
      hospital,
      type,
      status: stillMissing ? '待整理' : '已整理',
      source: isComplete ? '模拟识别（虚构演示）' : '待整理',
      tags,
      localPath: localPaths[0] || '',
      localPaths,
      documentPath: assetKind === 'pdf' ? (draft.documentPath || '') : '',
      assetKind,
      pageCount: assetKind === 'pdf' ? 0 : Math.max(localPaths.length, 1),
      importedAt: new Date().toISOString(),
      originalMetadata: {
        date: isComplete ? '2026-03-15' : '日期待补充',
        hospital: isComplete ? '某市第一医院 · 影像科' : '机构待补充',
        type: isComplete ? '影像报告' : '资料类型待补充'
      },
      metadataSources: {
        date: fieldSource(organizer.date),
        hospital: fieldSource(organizer.hospital),
        type: fieldSource(organizer.type)
      },
      originalMetadataSources: {
        date: isComplete ? { source: '模拟识别（虚构演示）', locator: '第 1 页（虚构演示）' } : { source: '待整理', locator: '无' },
        hospital: isComplete ? { source: '模拟识别（虚构演示）', locator: '第 1 页（虚构演示）' } : { source: '待整理', locator: '无' },
        type: isComplete ? { source: '模拟识别（虚构演示）', locator: '第 1 页（虚构演示）' } : { source: '待整理', locator: '无' }
      },
      userSupplement: {
        date: Boolean(!isComplete && useOrganizer && organizer.date),
        hospital: Boolean(!isComplete && useOrganizer && organizer.hospital),
        type: Boolean(!isComplete && useOrganizer && organizer.type),
        tag: Boolean(!isComplete && useOrganizer && organizer.tag)
      }
    }

    app.addRecord(record)
    app.globalData.draft = null
    wx.showToast({ title: '已加入本次演示', icon: 'success' })
    setTimeout(() => wx.redirectTo({ url: '/pages/home/index' }), 350)
  },

  onUnload() {
    app.globalData.draft = null
  }
})

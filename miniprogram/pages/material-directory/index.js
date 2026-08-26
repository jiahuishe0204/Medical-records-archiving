const app = getApp()

Page({
  data: {
    directoryRecords: [],
    presentationRecords: [],
    presentationIndex: 0,
    currentPresentation: null
  },

  onShow() {
    const selectedIds = app.globalData.materialSelection || []
    const selectedSet = new Set(selectedIds)
    const directoryRecords = app.globalData.records
      .filter((record) => selectedSet.has(record.id))
      .sort(this.sortByDate)
    this.setData({ directoryRecords })
  },

  sortByDate(left, right) {
    const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    if (isDate(left.date) && isDate(right.date)) {
      return left.date.localeCompare(right.date)
    }
    if (isDate(left.date)) {
      return -1
    }
    if (isDate(right.date)) {
      return 1
    }
    return 0
  },

  openRecord(event) {
    wx.navigateTo({ url: `/pages/viewer/index?id=${event.currentTarget.dataset.id}` })
  },

  startPresentation(event) {
    const startId = event.currentTarget.dataset.id
    const presentationRecords = this.data.directoryRecords.map((record) => {
      const pages = Array.isArray(record.localPaths) && record.localPaths.length
        ? record.localPaths
        : (record.localPath ? [record.localPath] : [])
      return { ...record, pages }
    })
    const requestedIndex = presentationRecords.findIndex((record) => record.id === startId)
    const presentationIndex = requestedIndex >= 0 ? requestedIndex : 0
    this.setData({
      presentationRecords,
      presentationIndex,
      currentPresentation: presentationRecords[presentationIndex] || null
    })
  },

  movePresentation(event) {
    const offset = Number(event.currentTarget.dataset.offset)
    const nextIndex = this.data.presentationIndex + offset
    if (nextIndex < 0 || nextIndex >= this.data.presentationRecords.length) {
      return
    }
    this.setData({
      presentationIndex: nextIndex,
      currentPresentation: this.data.presentationRecords[nextIndex]
    })
  },

  openPresentationDocument() {
    const documentPath = this.data.currentPresentation && this.data.currentPresentation.documentPath
    if (!documentPath || typeof wx.openDocument !== 'function') {
      wx.showToast({ title: '当前环境无法打开 PDF', icon: 'none' })
      return
    }
    wx.openDocument({
      filePath: documentPath,
      fileType: 'pdf',
      showMenu: false,
      fail: () => wx.showToast({ title: 'PDF 打开失败，请重试', icon: 'none' })
    })
  },

  exitPresentation() {
    this.setData({
      presentationRecords: [],
      presentationIndex: 0,
      currentPresentation: null
    })
  }
})

const app = getApp()

Page({
  data: {
    records: [],
    selectedIds: []
  },

  onShow() {
    const records = [...app.globalData.records].sort(this.sortByDate)
    const availableIds = new Set(records.map((record) => record.id))
    const selectedIds = (app.globalData.materialSelection || [])
      .filter((id) => availableIds.has(id))
    app.globalData.materialSelection = selectedIds
    this.setData({
      records: this.markSelectedRecords(records, selectedIds),
      selectedIds
    })
  },

  markSelectedRecords(records, selectedIds) {
    const selectedSet = new Set(selectedIds)
    return records.map((record) => ({
      ...record,
      isSelected: selectedSet.has(record.id)
    }))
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

  toggleRecord(event) {
    const id = event.currentTarget.dataset.id
    const selectedIds = this.data.selectedIds.includes(id)
      ? this.data.selectedIds.filter((selectedId) => selectedId !== id)
      : [...this.data.selectedIds, id]
    app.globalData.materialSelection = selectedIds
    this.setData({
      selectedIds,
      records: this.markSelectedRecords(this.data.records, selectedIds)
    })
  },

  createDirectory() {
    if (!this.data.selectedIds.length) {
      wx.showToast({ title: '请先点选资料卡片', icon: 'none' })
      return
    }
    app.globalData.materialSelection = [...this.data.selectedIds]
    wx.navigateTo({ url: '/pages/material-directory/index' })
  }
})

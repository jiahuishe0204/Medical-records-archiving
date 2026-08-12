const app = getApp()

Page({
  data: {
    records: [],
    selectedIds: [],
    showDirectory: false
  },

  onShow() {
    this.setData({ records: app.globalData.records, selectedIds: [], showDirectory: false })
  },

  toggleRecord(event) {
    const id = event.currentTarget.dataset.id
    const selectedIds = this.data.selectedIds.includes(id)
      ? this.data.selectedIds.filter((selectedId) => selectedId !== id)
      : [...this.data.selectedIds, id]
    this.setData({ selectedIds })
  },

  createDirectory() {
    if (!this.data.selectedIds.length) {
      wx.showToast({ title: '请选择至少一份资料', icon: 'none' })
      return
    }
    this.setData({ showDirectory: true })
  },

  openRecord(event) {
    wx.navigateTo({ url: `/pages/viewer/index?id=${event.currentTarget.dataset.id}` })
  }
})

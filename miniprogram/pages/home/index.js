const app = getApp()

Page({
  data: {
    records: []
  },

  onShow() {
    this.setData({ records: app.globalData.records })
  },

  goImport() {
    wx.navigateTo({ url: '/pages/import/index' })
  },

  goTimeline() {
    wx.navigateTo({ url: '/pages/timeline/index' })
  },

  goMaterials() {
    wx.navigateTo({ url: '/pages/materials/index' })
  },

  goPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/index' })
  },

  openRecord(event) {
    wx.navigateTo({ url: `/pages/viewer/index?id=${event.currentTarget.dataset.id}` })
  }
})

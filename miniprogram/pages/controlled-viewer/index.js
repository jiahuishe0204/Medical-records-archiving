const app = getApp()

Page({
  data: {
    localPath: '',
    isDemo: false
  },

  onLoad(options) {
    if (options && options.mode === 'demo') {
      this.setData({ isDemo: true })
      return
    }
    const localCheck = app.globalData.localCheck
    if (!localCheck || !localCheck.localPath) {
      wx.showToast({ title: '未选择原件图片', icon: 'none' })
      setTimeout(() => wx.reLaunch({ url: '/pages/home/index' }), 200)
      return
    }
    this.setData({ localPath: localCheck.localPath, isDemo: false })
  },

  finishCheck() {
    app.globalData.localCheck = null
    wx.navigateBack()
  },

  onUnload() {
    app.globalData.localCheck = null
  }
})

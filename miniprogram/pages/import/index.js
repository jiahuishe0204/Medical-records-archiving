const app = getApp()

Page({
  data: {
    scenario: 'complete',
    scenarioLabel: '完整识别示例',
    controlledSelectionHint: ''
  },

  chooseScenario(event) {
    const scenario = event.currentTarget.dataset.scenario
    this.setData({
      scenario,
      scenarioLabel: scenario === 'complete' ? '完整识别示例' : '识别缺项示例'
    })
  },

  createDraft(file) {
    app.globalData.draft = {
      title: file ? '本次演示图片' : '虚构影像报告示例',
      localPath: file ? file.tempFilePath : '',
      scenario: this.data.scenario
    }
    wx.navigateTo({ url: '/pages/save/index' })
  },

  chooseImage() {
    wx.showModal({
      title: '仅限虚构测试资料',
      content: '仅可选择完全虚构的测试图片。原型不调用上传或持久化保存；图片临时副本由微信运行环境管理，不能承诺系统级擦除。请勿选择真实病例、报告或含个人信息的图片。',
      confirmText: '继续选择',
      cancelText: '取消',
      success: (modalResult) => {
        if (!modalResult.confirm) {
          return
        }
        wx.chooseMedia({
          count: 1,
          mediaType: ['image'],
          sourceType: ['album', 'camera'],
          success: (result) => this.createDraft(result.tempFiles[0]),
          fail: () => wx.showToast({ title: '未选择资料', icon: 'none' })
        })
      }
    })
  },

  startControlledCheck() {
    this.setData({ controlledSelectionHint: '正在打开系统相册…' })
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album'],
      success: (result) => {
        const localPath = result.tempFilePaths && result.tempFilePaths[0]
        if (!localPath) {
          this.setData({ controlledSelectionHint: '未选择图片。请只选择一张完全虚构的普通图片。' })
          wx.showToast({ title: '未选择图片', icon: 'none' })
          return
        }
        this.setData({ controlledSelectionHint: '' })
        app.globalData.localCheck = { localPath }
        wx.navigateTo({ url: '/pages/controlled-viewer/index' })
      },
      fail: () => {
        this.setData({ controlledSelectionHint: '未选择图片；若系统相册没有打开，请检查微信相册权限后重试。' })
        wx.showToast({ title: '未选择图片', icon: 'none' })
      }
    })
  },

  useDemo() {
    this.createDraft(null)
  }
})

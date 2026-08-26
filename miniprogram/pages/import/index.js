const app = getApp()

Page({
  data: {
    scenario: 'complete',
    scenarioLabel: '完整识别示例',
    controlledSelectionHint: '',
    importHint: ''
  },

  chooseScenario(event) {
    const scenario = event.currentTarget.dataset.scenario
    this.setData({
      scenario,
      scenarioLabel: {
        complete: '完整识别示例',
        incomplete: '识别缺项示例',
        unrecognized: '未识别示例'
      }[scenario]
    })
  },

  createDraft(files) {
    const selectedFiles = Array.isArray(files) ? files : []
    const localPaths = selectedFiles
      .map((file) => file.tempFilePath || file.path || '')
      .filter(Boolean)
    app.globalData.draft = {
      title: localPaths.length ? '本次虚构演示资料' : '虚构影像报告示例',
      localPath: localPaths[0] || '',
      localPaths,
      pageCount: Math.max(localPaths.length, 1),
      assetKind: 'image',
      documentPath: '',
      scenario: this.data.scenario
    }
    wx.navigateTo({ url: '/pages/save/index' })
  },

  createDocumentDraft(file) {
    app.globalData.draft = {
      title: '本次虚构 PDF 资料',
      localPath: '',
      localPaths: [],
      pageCount: 0,
      assetKind: 'pdf',
      documentPath: file.path || file.tempFilePath || '',
      scenario: this.data.scenario
    }
    wx.navigateTo({ url: '/pages/save/index' })
  },

  confirmFictionalSelection(action) {
    wx.showModal({
      title: '仅限虚构测试资料',
      content: '仅可选择完全虚构的测试图片。原型不调用上传或持久化保存；图片临时副本由微信运行环境管理，不能承诺系统级擦除。请勿选择真实病例、报告或含个人信息的图片。',
      confirmText: '继续选择',
      cancelText: '取消',
      success: (modalResult) => {
        if (!modalResult.confirm) {
          this.setData({ importHint: '已取消选择，没有产生收纳记录。' })
          return
        }
        action()
      }
    })
  },

  chooseFromCamera() {
    this.chooseMediaFrom('camera')
  },

  chooseFromAlbum() {
    this.chooseMediaFrom('album')
  },

  chooseMediaFrom(sourceType) {
    this.confirmFictionalSelection(() => {
      wx.chooseMedia({
        count: sourceType === 'camera' ? 1 : 9,
        mediaType: ['image'],
        sourceType: [sourceType],
        success: (result) => this.acceptSelectedFiles(result.tempFiles || []),
        fail: () => this.handleSelectionFailure('未选择图片；可返回后改用其他入口。')
      })
    })
  },

  chooseFromChatImage() {
    this.confirmFictionalSelection(() => {
      if (typeof wx.chooseMessageFile !== 'function') {
        this.handleSelectionFailure('当前微信版本不支持聊天图片选择，请改用相册。')
        return
      }
      wx.chooseMessageFile({
        count: 9,
        type: 'image',
        success: (result) => this.acceptSelectedFiles(result.tempFiles || []),
        fail: () => this.handleSelectionFailure('未选择聊天图片；可返回后改用相册。')
      })
    })
  },

  chooseFromChatPdf() {
    this.confirmFictionalSelection(() => {
      if (typeof wx.chooseMessageFile !== 'function') {
        this.handleSelectionFailure('当前微信版本不支持聊天文件选择。')
        return
      }
      wx.chooseMessageFile({
        count: 1,
        type: 'file',
        extension: ['pdf'],
        success: (result) => this.acceptSelectedDocument(result.tempFiles || []),
        fail: () => this.handleSelectionFailure('未选择 PDF；可返回后改用图片入口。')
      })
    })
  },

  isSupportedImage(file) {
    const fileName = String(file.name || file.path || file.tempFilePath || '').toLowerCase()
    return /\.(jpe?g|png|webp)$/.test(fileName)
  },

  isSupportedDocument(file) {
    const fileName = String(file.name || file.path || file.tempFilePath || '').toLowerCase()
    return /\.pdf$/.test(fileName)
  },

  acceptSelectedDocument(files) {
    const file = files[0]
    if (!file || !(file.path || file.tempFilePath) || !this.isSupportedDocument(file)) {
      this.handleSelectionFailure('当前原型只支持 PDF 文件，请重新选择。')
      return
    }
    this.setData({ importHint: '已选择一份 PDF；原件将在本机文档查看器中打开。' })
    this.createDocumentDraft(file)
  },

  acceptSelectedFiles(files) {
    const validFiles = files.filter((file) => file && (file.tempFilePath || file.path))
    if (!validFiles.length) {
      this.handleSelectionFailure('没有取得可查看的图片，请重新选择。')
      return
    }
    if (validFiles.length === 1) {
      this.setData({ importHint: '' })
      this.createDraft(validFiles)
      return
    }
    wx.showModal({
      title: '组成一份多页资料？',
      content: `已选择 ${validFiles.length} 张图片。确认它们属于同一份资料并按当前顺序保存；若来自不同资料，请取消后分别收纳。`,
      confirmText: '组成一份',
      cancelText: '重新选择',
      success: (result) => {
        if (!result.confirm) {
          this.setData({ importHint: '未合并图片，请重新选择同一份资料的页面。' })
          return
        }
        this.setData({ importHint: `已按选择顺序组成 ${validFiles.length} 页资料。` })
        this.createDraft(validFiles)
      }
    })
  },

  handleSelectionFailure(message) {
    this.setData({ importHint: message })
    wx.showToast({ title: '未选择资料', icon: 'none' })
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
    this.createDraft([])
  }
})

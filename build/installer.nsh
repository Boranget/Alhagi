; ============================================================
; Alhagi NSIS 自定义安装步骤
; ============================================================
;
; 升级时安装包会先运行旧版卸载器（它会通知 Shell 关联已移除），
; 再重新注册 ProgID。如果安装结束后不通知 Shell，资源管理器会继续
; 使用“无关联”的缓存，双击 .md 可能暂时打不开。
;
; installSection 在 registerFileAssociations 之后插入 customInstall，
; 因此这里通知可以确保升级后立即按新的 ProgID 解析。
!macro customInstall
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0x1000, 0, 0)'
!macroend

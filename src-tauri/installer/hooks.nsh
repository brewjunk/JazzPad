; Registers the file types from the table in docs/SPEC.md, for the current user only.
;
; Installing does not change what a file opens with. Types that JazzPad may open by default get a ProgID
; and are listed under Capabilities, which makes them appear on JazzPad's page in Windows settings,
; where the user confirms them. "Make default" in JazzPad reads them there too, and takes those that
; Windows lets it take (src/defaults.rs). The others only get an entry under "Open with".

!define CAPABILITIES "Software\${PRODUCTNAME}\Capabilities"
!define APPLICATION "Software\Classes\Applications\${MAINBINARYNAME}.exe"

!macro EachDefaultType ACTION
  !insertmacro ${ACTION} ".txt" "txt"
  !insertmacro ${ACTION} ".log" "log"
  !insertmacro ${ACTION} ".csv" "code"
  !insertmacro ${ACTION} ".json" "code"
  !insertmacro ${ACTION} ".jsonc" "code"
  !insertmacro ${ACTION} ".xml" "code"
  !insertmacro ${ACTION} ".yaml" "code"
  !insertmacro ${ACTION} ".yml" "code"
  !insertmacro ${ACTION} ".toml" "code"
  !insertmacro ${ACTION} ".ini" "code"
  !insertmacro ${ACTION} ".cfg" "code"
  !insertmacro ${ACTION} ".conf" "code"
  !insertmacro ${ACTION} ".env" "code"
  !insertmacro ${ACTION} ".py" "code"
  !insertmacro ${ACTION} ".c" "code"
  !insertmacro ${ACTION} ".h" "code"
  !insertmacro ${ACTION} ".cpp" "code"
  !insertmacro ${ACTION} ".hpp" "code"
  !insertmacro ${ACTION} ".cs" "code"
  !insertmacro ${ACTION} ".rs" "code"
  !insertmacro ${ACTION} ".go" "code"
  !insertmacro ${ACTION} ".java" "code"
  !insertmacro ${ACTION} ".kt" "code"
  !insertmacro ${ACTION} ".rb" "code"
  !insertmacro ${ACTION} ".php" "code"
  !insertmacro ${ACTION} ".lua" "code"
  !insertmacro ${ACTION} ".sql" "code"
  !insertmacro ${ACTION} ".sh" "code"
  !insertmacro ${ACTION} ".css" "code"
  !insertmacro ${ACTION} ".scss" "code"
  !insertmacro ${ACTION} ".js" "code"
  !insertmacro ${ACTION} ".mjs" "code"
  !insertmacro ${ACTION} ".ts" "code"
  !insertmacro ${ACTION} ".tsx" "code"
  !insertmacro ${ACTION} ".jsx" "code"
  !insertmacro ${ACTION} ".svelte" "code"
  !insertmacro ${ACTION} ".vue" "code"
  !insertmacro ${ACTION} ".ps1" "code"
  !insertmacro ${ACTION} ".psm1" "code"
!macroend

!macro EachOpenWithType ACTION
  !insertmacro ${ACTION} ".bat"
  !insertmacro ${ACTION} ".cmd"
  !insertmacro ${ACTION} ".vbs"
  !insertmacro ${ACTION} ".reg"
  !insertmacro ${ACTION} ".md"
!macroend

!macro AddKind KIND NAME
  WriteRegStr SHCTX "Software\Classes\JazzPad.${KIND}" "" "${NAME}"
  WriteRegStr SHCTX "Software\Classes\JazzPad.${KIND}\DefaultIcon" "" "$INSTDIR\jazz-${KIND}.ico,0"
  WriteRegStr SHCTX "Software\Classes\JazzPad.${KIND}\shell\open" "" "Open with ${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\JazzPad.${KIND}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro AddDefaultType EXTENSION KIND
  WriteRegStr SHCTX "Software\Classes\${EXTENSION}\OpenWithProgids" "JazzPad.${KIND}" ""
  WriteRegStr SHCTX "${CAPABILITIES}\FileAssociations" "${EXTENSION}" "JazzPad.${KIND}"
!macroend

; Puts back what "Make default" replaced. Keys that are empty afterwards were most likely made by JazzPad.
!macro RemoveDefaultType EXTENSION KIND
  ReadRegStr $0 SHCTX "Software\Classes\${EXTENSION}" ""
  ${If} $0 == "JazzPad.${KIND}"
    ReadRegStr $0 SHCTX "Software\${PRODUCTNAME}\Earlier" "${EXTENSION}"
    ${If} $0 == ""
      DeleteRegValue SHCTX "Software\Classes\${EXTENSION}" ""
    ${Else}
      WriteRegStr SHCTX "Software\Classes\${EXTENSION}" "" "$0"
    ${EndIf}
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\${EXTENSION}\OpenWithProgids" "JazzPad.${KIND}"
  DeleteRegKey /ifempty SHCTX "Software\Classes\${EXTENSION}\OpenWithProgids"
  DeleteRegKey /ifempty SHCTX "Software\Classes\${EXTENSION}"
!macroend

!macro AddOpenWithType EXTENSION
  WriteRegStr SHCTX "${APPLICATION}\SupportedTypes" "${EXTENSION}" ""
  WriteRegStr SHCTX "Software\Classes\${EXTENSION}\OpenWithList\${MAINBINARYNAME}.exe" "" ""
!macroend

!macro RemoveOpenWithType EXTENSION
  DeleteRegKey SHCTX "Software\Classes\${EXTENSION}\OpenWithList\${MAINBINARYNAME}.exe"
  DeleteRegKey /ifempty SHCTX "Software\Classes\${EXTENSION}\OpenWithList"
  DeleteRegKey /ifempty SHCTX "Software\Classes\${EXTENSION}"
!macroend

; "JazzPad File" in the New menu of Explorer, which needs a type of its own for that. JazzPad creates
; a file without this extension.
!macro AddNewMenu
  WriteRegStr SHCTX "Software\Classes\JazzPad.new" "" "JazzPad File"
  WriteRegStr SHCTX "Software\Classes\JazzPad.new\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\JazzPad.new\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\.jazzpad" "" "JazzPad.new"
  WriteRegStr SHCTX "Software\Classes\.jazzpad\ShellNew" "Command" '"$INSTDIR\${MAINBINARYNAME}.exe" --new "%1"'
!macroend

!macro RemoveNewMenu
  DeleteRegKey SHCTX "Software\Classes\.jazzpad"
  DeleteRegKey SHCTX "Software\Classes\JazzPad.new"
!macroend

; Explorer reads icons and types again.
!macro TellExplorer
  System::Call 'Shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro AddKind "txt" "Text document"
  !insertmacro AddKind "log" "Log file"
  !insertmacro AddKind "code" "Code file"

  WriteRegStr SHCTX "${CAPABILITIES}" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${CAPABILITIES}" "ApplicationDescription" "A simple text and script editor"
  WriteRegStr SHCTX "${CAPABILITIES}" "ApplicationIcon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}" "${CAPABILITIES}"
  !insertmacro EachDefaultType AddDefaultType

  WriteRegStr SHCTX "${APPLICATION}" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${APPLICATION}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro EachOpenWithType AddOpenWithType
  !insertmacro AddNewMenu

  !insertmacro TellExplorer
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro EachDefaultType RemoveDefaultType
  !insertmacro EachOpenWithType RemoveOpenWithType
  !insertmacro RemoveNewMenu
  DeleteRegKey SHCTX "Software\${PRODUCTNAME}\Earlier"
  DeleteRegKey SHCTX "Software\Classes\JazzPad.txt"
  DeleteRegKey SHCTX "Software\Classes\JazzPad.log"
  DeleteRegKey SHCTX "Software\Classes\JazzPad.code"
  DeleteRegKey SHCTX "${APPLICATION}"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}"
  DeleteRegKey SHCTX "${CAPABILITIES}"
  ; Tauri leaves the folder here for a later installation.
  DeleteRegValue SHCTX "Software\${PRODUCTNAME}\${PRODUCTNAME}" ""
  DeleteRegKey /ifempty SHCTX "Software\${PRODUCTNAME}\${PRODUCTNAME}"
  DeleteRegKey /ifempty SHCTX "Software\${PRODUCTNAME}"
  !insertmacro TellExplorer
!macroend

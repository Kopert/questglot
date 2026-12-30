; An update first removes the old version. The normal way deletes the whole folder, and with it the data of portable mode.
!macro customRemoveFiles
  SetOutPath $TEMP
  ${If} ${FileExists} "$INSTDIR\Questglot data\*.*"
    FindFirst $R0 $R1 "$INSTDIR\*.*"
    ${DoWhile} $R1 != ""
      ${If} $R1 != "."
      ${AndIf} $R1 != ".."
      ${AndIf} $R1 != "Questglot data"
        ${If} ${FileExists} "$INSTDIR\$R1\*.*"
          RMDir /r "$INSTDIR\$R1"
        ${Else}
          Delete "$INSTDIR\$R1"
        ${EndIf}
      ${EndIf}
      FindNext $R0 $R1
    ${Loop}
    FindClose $R0
  ${Else}
    RMDir /r $INSTDIR
  ${EndIf}
!macroend

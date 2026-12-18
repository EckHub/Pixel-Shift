; Compile with Inno Setup 6.4.3 after the native Windows x64 Tauri release build.
#define AppExe "pixel-shift.exe"
#define Binary "target\release\" + AppExe
#define Version GetStringFileInfo(Binary, "ProductVersion")

[Setup]
AppId=com.elar.pixelshift
AppName=Pixel Shift
AppVersion={#Version}
AppPublisher=ELAR
VersionInfoCompany=ELAR
VersionInfoDescription=Pixel Shift Setup
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Pixel Shift
DisableProgramGroupPage=yes
DefaultGroupName=Pixel Shift
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=icons\icon.ico
UninstallDisplayIcon={app}\{#AppExe}
OutputDir=target\installer
OutputBaseFilename=Pixel-Shift-v{#Version}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
SetupLogging=no
; Never terminate a live display session or its recovery process.
CloseApplications=no
RestartApplications=no
AllowNoIcons=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"

[CustomMessages]
en.Runtime=Install Microsoft Edge WebView2 Runtime before installing Pixel Shift.
tr.Runtime=Pixel Shift kurulumundan önce Microsoft Edge WebView2 Runtime yükleyin.
es.Runtime=Instale Microsoft Edge WebView2 Runtime antes de instalar Pixel Shift.
de.Runtime=Installieren Sie vor Pixel Shift die Microsoft Edge WebView2 Runtime.
fr.Runtime=Installez Microsoft Edge WebView2 Runtime avant Pixel Shift.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; WebView2 profiles and recovery state are outside the installation directory.
Source: "{#Binary}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Pixel Shift"; Filename: "{app}\{#AppExe}"
Name: "{userdesktop}\Pixel Shift"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,Pixel Shift}"; Flags: postinstall nowait skipifsilent

[Code]
function HasRuntime(Root: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(Root,
    'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'pv', Version) and (Version <> '') and (Version <> '0.0.0.0');
end;

function InitializeSetup(): Boolean;
begin
  Result := HasRuntime(HKLM32) or HasRuntime(HKCU);
  if not Result then
    SuppressibleMsgBox(CustomMessage('Runtime'), mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Command: String;
  RunKey: String;
begin
  if Step = usPostUninstall then begin
    RunKey := 'Software\Microsoft\Windows\CurrentVersion\Run';
    if RegQueryStringValue(HKCU, RunKey, 'Pixel Shift', Command) and
       (CompareText(Command, ExpandConstant('"{app}\{#AppExe}"')) = 0) then
      RegDeleteValue(HKCU, RunKey, 'Pixel Shift');
  end;
end;

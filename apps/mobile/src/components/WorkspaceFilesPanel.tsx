/** Standalone panel for an authenticated development-host file capability.
 * Parent must supply a verified, session-bound transport; do not render for
 * GitHub Actions or an unverified gateway. No automatic sending to an agent. */
import React,{useEffect,useRef,useState} from 'react';
import {View,Text,Pressable,ScrollView,TextInput,StyleSheet} from 'react-native';
import {File,Directory,Paths} from 'expo-file-system';
import {setStringAsync} from 'expo-clipboard';
import {colors,spacing,radius} from '../theme';
export type WorkspaceEntry={name:string;path:string;remotePath:string;kind:'directory'|'file';size:number};
export interface WorkspaceFilesTransport {
 list(path:string):Promise<{entries:WorkspaceEntry[];root:string;maxFileBytes:number}>;
 mkdir(path:string):Promise<void>;
 upload(path:string,bytes:Uint8Array<ArrayBuffer>):Promise<{remotePath:string}>;
 download(path:string):Promise<Uint8Array<ArrayBuffer>>;
}
const safeName=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const MAX=16*1024*1024;
export function WorkspaceFilesPanel({transport,rtl=false,onInsertPath}:{transport:WorkspaceFilesTransport;rtl?:boolean;onInsertPath?:(literal:string)=>void}) {
 const [folder,setFolder]=useState(''),[entries,setEntries]=useState<WorkspaceEntry[]>([]),[root,setRoot]=useState(''),[newFolder,setNewFolder]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const generation=useRef(0),busyRef=useRef(false),live=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const tr=(en:string,ar:string)=>rtl?ar:en;
 const pathFor=(name:string)=>folder?folder+'/'+name:name;
 const refresh=async(path=folder)=>{
  const e=++generation.current;
  try{
   const result=await transport.list(path);
   if(generation.current!==e)return;
   setEntries(result.entries);setRoot(result.root);
  }catch{if(generation.current===e){setEntries([]);setMessage(tr('Unable to open folder.','تعذّر فتح المجلد.'));}}
 };
 useEffect(()=>{void refresh();return()=>{generation.current++;};},[transport,folder]);
 const act=async(fn:()=>Promise<void>)=>{
  if(busyRef.current)return;
  busyRef.current=true;setBusy(true);setMessage('');
  try{await fn();}catch{setMessage(tr('Operation failed. Check permissions, file size and name.','تعذّرت العملية. راجع الصلاحيات وحجم الملف واسمه.'));}
  finally{busyRef.current=false;setBusy(false);}
 };
 const pick=()=>act(async()=>{
  const selection=await File.pickFileAsync({multipleFiles:false});
  if(selection.canceled)return;
  const file=selection.result;
  if(!safeName.test(file.name)||file.size>MAX||file.size<0)throw new Error('Unsupported file name or size');
  const bytes=await file.bytes();if(bytes.byteLength>MAX)throw new Error('File too large');
  if(!live.current)return;
  await transport.upload(pathFor(file.name),bytes);
  setMessage(tr('Uploaded to this project session.','تم الرفع إلى جلسة المشروع.'));
  await refresh();
 });
 const createFolder=()=>act(async()=>{
  if(!safeName.test(newFolder))throw new Error('Invalid folder');
  await transport.mkdir(pathFor(newFolder));setNewFolder('');await refresh();
 });
 const download=(entry:WorkspaceEntry)=>act(async()=>{
  if(entry.kind!=='file'||entry.size>MAX||!safeName.test(entry.name))throw new Error('Unsupported file');
  const data=await transport.download(entry.path);
  if(!live.current)return;
  if(data.byteLength>MAX)throw new Error('File too large');
  // Save to the app's document area without replacing existing local files.
  const local=new Directory(Paths.document,'agenthub-downloaded-files');
  if(!local.exists)await local.create({idempotent:true});
  const target=new File(local,entry.name);
  if(target.exists)throw new Error('Already exists');
  await target.create({overwrite:false});await target.write(data);
  setMessage(tr('Saved locally in Agent Hub documents.','اتحفظ داخل مستندات Agent Hub على الجهاز.'));
 });
 const button=(title:string,fn:()=>void,key=title)=><Pressable key={key} accessibilityRole="button" disabled={busy} onPress={fn} style={[styles.button,busy&&{opacity:0.5}]}><Text style={styles.buttonText}>{title}</Text></Pressable>;
 return <View style={styles.panel}>
  <Text style={styles.title}>{tr('Project files','ملفات المشروع')}</Text>
  <Text style={styles.path}>{root}{folder?'/'+folder:''}</Text>
  <Text style={styles.hint}>{tr('Session upload folder only · 16 MB per file · do not upload credentials','مجلد رفع الجلسة فقط · ١٦ ميجابايت لكل ملف · لا ترفع بيانات الدخول')}</Text>
  <View style={styles.row}>{button(tr('Upload from phone','رفع من الهاتف'),pick)}{button(tr('Refresh','تحديث'),()=>void refresh())}{folder?button(tr('Up','رجوع'),()=>setFolder(folder.split('/').slice(0,-1).join('/'))):null}</View>
  <View style={styles.row}><TextInput value={newFolder} onChangeText={setNewFolder} style={styles.input} placeholder={tr('Folder name (Latin letters)','اسم المجلد بحروف لاتينية')} placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} editable={!busy}/>{button(tr('New folder','مجلد جديد'),createFolder)}</View>
  {message?<Text accessibilityRole="alert" style={styles.hint}>{message}</Text>:null}
  <ScrollView>{entries.map(e=><View key={e.path} style={styles.item}>
   <Pressable disabled={busy||e.kind!=='directory'} onPress={()=>setFolder(e.path)}><Text style={styles.name}>{e.kind==='directory'?'▸ ':''}{e.name}</Text><Text style={styles.hint}>{e.kind==='file'?e.size+' B':tr('Folder','مجلد')}</Text></Pressable>
   <View style={styles.row}>{button(tr('Copy path','نسخ المسار'),()=>void act(async()=>{await setStringAsync(e.remotePath);setMessage(tr('Path copied.','تم نسخ المسار.'));}))}
   {onInsertPath?button(tr('Add path to draft','إضافة المسار للمسودة'),()=>onInsertPath(e.remotePath)):null}
   {e.kind==='file'?button(tr('Download','تنزيل'),()=>void download(e)):null}</View>
  </View>)}</ScrollView>
 </View>;
}
const styles=StyleSheet.create({
 panel:{flex:1,padding:spacing.md,backgroundColor:colors.bg},title:{fontSize:20,fontWeight:'600',color:colors.textPrimary},
 path:{fontSize:12,color:colors.textPrimary,marginVertical:spacing.xs},hint:{fontSize:12,color:colors.textSecondary,marginBottom:spacing.xs},
 row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:spacing.xs,marginVertical:spacing.xs},
 button:{padding:spacing.sm,borderRadius:radius.sm,borderWidth:1,borderColor:colors.border},buttonText:{color:colors.brand,fontSize:13},
 input:{flex:1,minWidth:160,padding:spacing.sm,borderWidth:1,borderColor:colors.border,color:colors.textPrimary,borderRadius:radius.sm},
 item:{borderBottomWidth:1,borderColor:colors.border,paddingVertical:spacing.sm},name:{color:colors.textPrimary,fontSize:15,fontWeight:'500'},
});

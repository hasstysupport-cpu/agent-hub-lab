"""Actual graphical input target used only by the authorized local CI smoke."""
import json,os,tkinter as tk
from pathlib import Path
base=Path(os.environ['DESKTOP_SMOKE_WORKSPACE'])
root=tk.Tk();root.title('Agent Hub Desktop · local automated smoke')
root.geometry('390x280+605+105');root.configure(bg='#182231');root.resizable(False,False)
tk.Label(root,text='LOCAL CI DESKTOP SMOKE',bg='#182231',fg='#48d8d0',font=('DejaVu Sans',14,'bold')).pack(pady=(20,8))
tk.Label(root,text='Actual Linux window. Sample data only.',bg='#182231',fg='#9ba9bb').pack(pady=(0,12))
entry=tk.Entry(root,width=29,bg='#101722',fg='#edf3fb',insertbackground='#48d8d0',font=('DejaVu Sans',12));entry.pack(ipady=5,pady=(0,12))
status=tk.StringVar(value='Waiting for remote pointer and keyboard')
def save():
 (base/'input-proof.txt').write_text(entry.get(),encoding='utf-8')
 status.set('Actual GUI write confirmed')
button=tk.Button(root,text='Save sample',command=save,bg='#48d8d0',fg='#101722',padx=15,pady=5,font=('DejaVu Sans',12,'bold'));button.pack()
tk.Label(root,textvariable=status,bg='#182231',fg='#48d8d0').pack(pady=12)
def coords():
 root.update_idletasks()
 def rect(w):return {'x':w.winfo_rootx(),'y':w.winfo_rooty(),'width':w.winfo_width(),'height':w.winfo_height()}
 (base/'coords.json').write_text(json.dumps({'entry':rect(entry),'button':rect(button)}))
root.after(1200,coords);root.mainloop()


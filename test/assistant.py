"""Local tests only. No contact with Keychain or the API."""
import base64
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"native"))
import advisor

class AssistantTest(unittest.TestCase):
    @patch.object(advisor,"keychain",return_value="test-key")
    def test_limits(self,secret):
        plan=dict(any=[],kind="screenshot",months=6,mb=0,goal=0,order="old",text="",exclude="")
        def service(payload,key):
            self.assertEqual(key,"test-key")
            self.assertNotIn("secret-scope",json.dumps(payload))
            self.assertNotIn("test-key",json.dumps(payload))
            self.assertTrue(payload["text"]["format"]["strict"])
            self.assertFalse(payload["store"])
            self.assertNotIn("tools",payload)
            return {"status":"completed","output":[{"type":"message","content":[
                {"type":"output_text","text":json.dumps(plan)}]}]}
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)
            def request():
                return advisor.handle(dict(op="plan",scope="secret-scope",query="capturas antiguas"),path,service)
            self.assertRaises(ValueError,request)
            secret.assert_not_called()
            (path/"advisor-limit").write_text("2")
            self.assertEqual(request(),{"plan":plan})
            plan["action"]="delete"
            self.assertRaises(ValueError,request)
            self.assertRaises(ValueError,request)
            self.assertEqual(advisor.handle({"op":"diagnostics"},path)["used"],2)
            self.assertEqual(secret.call_count,2)

    def test_budget(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)
            (path/"advisor-limit").write_text("40")
            (path/"advisor-budget").write_text("10000")
            state=advisor.usage(path,True)
            self.assertRaises(ValueError,advisor.usage,path,True)
            self.assertEqual(advisor.usage(path)["used"],1)
            advisor.settle(path,state["month"],{"input_tokens":1000,"output_tokens":100})
            self.assertEqual(advisor.usage(path)["estimate"],.0012)
            self.assertRaises(ValueError,advisor.usage,path,True)

    @patch.object(advisor,"keychain",return_value="fake")
    def test_compare(self,secret):
        img="data:image/jpeg;base64,"+base64.b64encode(b"\xff\xd8\xffabc\xff\xd9").decode()
        msg={"op":"compare","task":"quality","images":[img,img],"query":"secret","scope":"secret"}
        result={"preferred":1,"notes":["Nítida","Oscura"]}
        def service(body,key):
            self.assertEqual(len(body["input"][0]["content"]),2)
            self.assertNotIn("secret",json.dumps(body))
            self.assertFalse(body["store"])
            return {"status":"completed","output":[{"type":"message","content":[
                {"type":"output_text","text":json.dumps(result)}]}]}
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            (root/"advisor-limit").write_text("20")
            self.assertEqual(advisor.handle(msg,root,service),result)
            for bad in [dict(images=[img]*5),dict(images=[]),dict(task="delete"),dict(images=["bad"])]:
                self.assertRaises(ValueError,advisor.handle,{**msg,**bad},root,service)
            self.assertEqual(secret.call_count,1)
            for bad in [dict(preferred=3),dict(notes=["only"]),dict(action="del")]:
                before=result.copy()
                result.update(bad)
                self.assertRaises(ValueError,advisor.handle,msg,root,service)
                result=before

    def test_vision(self):
        data="data:image/jpeg;base64,"+base64.b64encode(b"\xff\xd8\xffabc\xff\xd9").decode()
        body=advisor.request_for(dict(op="vision",image=data,query="DO_NOT_SEND"))
        self.assertNotIn("DO_NOT_SEND",json.dumps(body))
        self.assertEqual(body["input"][0]["content"],[dict(type="input_image",image_url=data,detail="low")])
        for msg in [dict(op="vision",image="bad"),dict(op="plan",query="A"*501),dict(op="delete")]:
            self.assertRaises(ValueError,advisor.request_for,msg)

if __name__=="__main__":unittest.main()

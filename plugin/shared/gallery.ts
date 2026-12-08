export const gallery = [
  {id:"work",title:"Project workspace",description:"Editable checklist and milestones",source:`$tasks = [{id:"t1",text:"Confirm requirements",done:true},{id:"t2",text:"Build components",done:false},{id:"t3",text:"Verify in Paseo",done:false}]
$milestones = [{id:"m1",text:"Design review",date:"2026-12-10",status:"done"},{id:"m2",text:"Release candidate",date:"2026-12-18",status:"in-progress"}]
root = Column([Todo("Tasks",$tasks),Plan("Milestones",$milestones)])`},
  {id:"dashboard",title:"Dashboard",description:"Metrics, status, progress and comparison",source:`root = Column([Row([Metric("Active projects",12,"Across 3 teams"),Progress("Sprint progress",7,10)]),Badge("On track","good"),Chart("Weekly throughput",["Mon","Tue","Wed","Thu","Fri"],[3,8,5,12,9]),Comparison("Response time (ms)",[{name:"Baseline",value:320},{name:"Candidate",value:190}]),Callout("Review complete","No blocking issues remain.","good")])`},
  {id:"data",title:"Data and activity",description:"A responsive table and event timeline",source:`root = Column([Table("Release checklist",["Task","Owner","Status"],[["Design","Mina","Done"],["Build","Jin","In progress"],["QA","Alex","Pending"]]),Timeline("Recent activity",[{time:"09:00",title:"Design approved",text:"Ready for development"},{time:"11:30",title:"Build started",text:"Component library updated"}])])`},
  {id:"organize",title:"Planning overview",description:"A board and calendar for project planning",source:`root = Column([Board("Release board",[{title:"To do",items:["QA review","Write docs"]},{title:"In progress",items:["Build components"]},{title:"Done",items:["Design"]}]),Calendar("December milestones","2026-12",[{date:"2026-12-10",title:"Review"},{date:"2026-12-18",title:"Release"}])])`},
  {id:"planning",title:"Editable planning",description:"Move cards and reschedule events without an agent turn",source:`$cards = [{id:"c1",text:"QA review",status:"To do"},{id:"c2",text:"Build UI",status:"In progress"},{id:"c3",text:"Design",status:"Done"}]
$events = [{id:"e1",text:"Design review",date:"2026-12-10"},{id:"e2",text:"Release",date:"2026-12-18"}]
root = Column([Kanban("Release board",["To do","In progress","Done"],$cards),Schedule("Milestones","2026-12",$events)])`},
  {id:"diagram",title:"Flow diagram",description:"Explore a directed graph and inspect incoming and outgoing connections",source:`root = Diagram("Build flow",[{id:"a",text:"Requirements"},{id:"b",text:"Design"},{id:"c",text:"Implementation"},{id:"d",text:"Tests"},{id:"e",text:"Release"}],[{from:"a",to:"b"},{from:"b",to:"c"},{from:"b",to:"d"},{from:"c",to:"e"},{from:"d",to:"e"}])`},
  {id:"forms",title:"Interactive controls",description:"Choice and calculator previews; nothing is sent",source:`$selected = "Standard"
$quantity = 4
root = Column([ChoiceForm("Choose a tier",["Standard","Pro","Team"],$selected),Calculator("Estimate",$quantity,25)])`},
  {id:"layout",title:"Layout",description:"Titled groups, notes and inline badges",source:`root = Column([Card("Release summary",[Text("One shared design system for chat and work panes."),Badge("Ready","info")]),Callout("Next step","Review the component gallery.","neutral")])`},
] as const;

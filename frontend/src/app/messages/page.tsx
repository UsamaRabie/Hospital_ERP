'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { MessageSquare, Send, Search, MapPin, DollarSign, ArrowRight } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { messageApi, doctorApi } from '@/lib/api';
import { connectSocket, disconnectSocket, getSocket } from '@/lib/socket';
import { IMessage, IDoctor } from '@/types';
import { useAppSelector } from '@/hooks/redux';
import { formatPrice } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default function MessagesPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [conversations, setConversations] = useState<any[]>([]);
  const [messages, setMessages] = useState<IMessage[]>([]);
  const [selectedUser, setSelectedUser] = useState<{ _id: string; name?: string; doctorId?: string } | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<IDoctor[]>([]);
  const [searching, setSearching] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimeout = useRef<NodeJS.Timeout | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    const container = messagesContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  };

  useEffect(() => { scrollToBottom(); }, [messages]);

  useEffect(() => { setIsTyping(false); }, [selectedUser?._id]);

  useEffect(() => {
    if (!user?._id) return;
    const socket = connectSocket(user._id);
    socket.on('newMessage', (msg: any) => {
      const isRelevant = (msg.sender === selectedUser?._id || msg.sender?._id === selectedUser?._id)
        || (msg.receiver === selectedUser?._id || msg.receiver?._id === selectedUser?._id);
      if (isRelevant) setMessages((prev) => [...prev, msg]);
      loadConversations();
    });
    socket.on('typing', (data: { userId: string }) => {
      if (data.userId === selectedUser?._id) setIsTyping(true);
    });
    socket.on('stopTyping', (data: { userId: string }) => {
      if (data.userId === selectedUser?._id) setIsTyping(false);
    });
    return () => { disconnectSocket(); };
  }, [user?._id, selectedUser?._id]);

  useEffect(() => { loadConversations(); }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const userId = params.get('userId');
    const userName = params.get('userName');
    if (userId) {
      setSelectedUser({ _id: userId, name: userName || undefined });
      loadMessages(userId);
    }
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) { setSearchResults([]); return; }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await doctorApi.getAll({ search: searchQuery, limit: 10 });
        setSearchResults(res.data.doctors || []);
      } catch (error) { console.error(error); }
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadConversations = async () => { try { const res = await messageApi.getConversations(); setConversations((res.data.conversations || []).filter((c: any) => c._id)); } catch (error) { console.error(error); } };
  const loadMessages = async (userId: string) => {
    try {
      const res = await messageApi.getConversation(userId);
      setMessages(res.data.messages || []);
    } catch (error) { console.error(error); }
  };

  const handleSelectDoctor = (doctor: IDoctor) => {
    const docUser = doctor.user as any;
    setSelectedUser({ _id: docUser._id, name: docUser.name, doctorId: doctor._id });
    setSearchQuery('');
    setSearchResults([]);
    loadMessages(docUser._id);
  };

  const handleSelectConversation = (conv: any) => {
    const other = conv._id;
    setSelectedUser({ _id: other._id, name: other.name, doctorId: other.doctorId || undefined });
    loadMessages(other._id);
  };

  const handleTyping = () => {
    const socket = getSocket();
    if (!socket || !selectedUser) return;
    socket.emit('typing', { receiverId: selectedUser._id });
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      socket.emit('stopTyping', { receiverId: selectedUser._id });
    }, 1500);
  };

  const handleSend = async () => {
    if (!newMessage.trim() || !selectedUser) return;
    const content = newMessage;
    setNewMessage('');
    if (typingTimeout.current) { clearTimeout(typingTimeout.current); typingTimeout.current = null; }
    getSocket()?.emit('stopTyping', { receiverId: selectedUser._id });
    try {
      // REST persists + the server relays 'newMessage' to the receiver's room
      const res = await messageApi.send({ receiverId: selectedUser._id, content });
      setMessages((prev) => [...prev, res.data.message]);
      loadConversations();
    } catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout>
      <div className="h-[calc(100vh-8rem)] flex gap-4">
        <Card className={`w-full lg:w-80 flex-shrink-0 flex flex-col ${selectedUser ? 'hidden lg:flex' : 'flex'}`}><CardContent className="p-4 space-y-2 flex-1 flex flex-col overflow-hidden">
          <div className="relative mb-2">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ابحث عن طبيب..." className="pr-10" />
          </div>
          <div className="flex-1 overflow-y-auto space-y-2">
            {searchQuery.trim() ? (
              searching ? (
                <div className="text-center py-8 text-sm text-muted-foreground">جاري البحث...</div>
              ) : searchResults.length > 0 ? (
                searchResults.map((doc) => {
                  const docUser = doc.user as any;
                  return (
                    <button key={doc._id} onClick={() => handleSelectDoctor(doc)} className={`w-full text-right p-3 rounded-lg transition-colors hover:bg-muted border ${selectedUser?._id === docUser?._id ? 'border-primary bg-primary/5' : 'border-transparent'}`}>
                      <div className="flex items-center gap-3 mb-1.5">
                        <Avatar src={docUser?.avatar} alt={docUser?.name} fallback={docUser?.name?.charAt(0) || '?'} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">د. {docUser?.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{doc.specialty}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mr-11">
                        <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{doc.clinicLocation}</span>
                        <span className="flex items-center gap-1"><DollarSign className="h-3 w-3" />{formatPrice(doc.consultationFee)}</span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-8 text-sm text-muted-foreground">لا توجد نتائج</div>
              )
            ) : conversations.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm"><MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />لا توجد محادثات</div>
            ) : (
              conversations.map((conv: any) => {
                const otherUser = conv._id;
                if (!otherUser) return null;
                return (
                  <button key={otherUser._id} onClick={() => handleSelectConversation(conv)} className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors ${selectedUser?._id === otherUser._id ? 'bg-primary/10' : 'hover:bg-muted'}`}>
                    <Avatar fallback={otherUser?.name?.charAt(0) || '?'} size="sm" />
                    <div className="text-right flex-1 min-w-0"><p className="text-sm font-medium truncate">{otherUser?.name}</p><p className="text-xs text-muted-foreground truncate">{conv.lastMessage?.content}</p></div>
                    {conv.unreadCount > 0 && <span className="h-5 w-5 bg-primary text-white text-xs rounded-full flex items-center justify-center">{conv.unreadCount}</span>}
                  </button>
                );
              })
            )}
          </div>
        </CardContent></Card>
        <Card className={`flex-1 flex flex-col ${!selectedUser ? 'hidden lg:flex' : 'flex'}`}>
          {selectedUser ? (
            <>
              <div className="p-4 border-b flex items-center gap-3">
                <button className="lg:hidden p-1 hover:bg-muted rounded" onClick={() => setSelectedUser(null)}>
                  <ArrowRight className="h-5 w-5" />
                </button>
                <Avatar fallback={selectedUser?.name?.charAt(0) || '?'} size="sm" />
                <div>
                  {selectedUser?.doctorId ? (
                    <Link href={`/doctors/${selectedUser.doctorId}`} className="font-medium hover:text-primary transition-colors">{selectedUser?.name}</Link>
                  ) : (
                    <span className="font-medium">{selectedUser?.name}</span>
                  )}
                  {isTyping && <p className="text-xs text-primary">يكتب...</p>}
                </div>
              </div>
              <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <div className="text-center py-16 text-muted-foreground text-sm">ابدأ المحادثة بإرسال رسالة</div>
                ) : (
                  messages.map((msg) => (
                    <div key={msg._id} className={`flex ${(typeof msg.sender === 'string' ? msg.sender : msg.sender?._id) === user?._id ? 'justify-start' : 'justify-end'}`}>
                      <div className={`max-w-[70%] p-3 rounded-xl text-sm ${(typeof msg.sender === 'string' ? msg.sender : msg.sender?._id) === user?._id ? 'bg-primary text-white' : 'bg-muted'}`}>{msg.content}</div>
                    </div>
                  ))
                )}
                {isTyping && (
                  <div className="flex justify-end">
                    <div className="bg-muted p-3 rounded-xl text-sm">
                      <span className="inline-flex gap-1">
                        <span className="w-2 h-2 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-2 h-2 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-2 h-2 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                      </span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
              <div className="p-4 border-t flex gap-2">
                <Input value={newMessage} onChange={(e) => { setNewMessage(e.target.value); handleTyping(); }} placeholder="اكتب رسالتك..." onKeyDown={(e) => e.key === 'Enter' && handleSend()} />
                <Button onClick={handleSend}><Send className="h-4 w-4" /></Button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground"><div className="text-center"><MessageSquare className="h-16 w-16 mx-auto mb-3 opacity-50" /><p>اختر محادثة للبدء</p></div></div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
}
